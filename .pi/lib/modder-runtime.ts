const platformError =
  "MODDER_PLATFORM: Requires macOS and Terraria.app with FNA.";
const missingError =
  "MODDER_MISSING: Prepare the pinned fork with install_runtime target=modder.";
const hashError = "MODDER_INTEGRITY: Unexpected file digest.";

import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  lstatSync,
  existsSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { readPaths } from "./game-paths.ts";

const run = promisify(execFile);
const commit = "dafc8a6c8f35ccd2025288880e6b763a1da41fa3";
const archiveSHA =
  "98a55ee37edf6e0217a2f4445fedb9ec5870429ad52b2ede6c5d464621a787ae";
const harmonySHA =
  "d64592e53090464559fce48612c9ca7c8dc73113841376b7aa3455f46fc5d579";
const digest = (file: string) =>
  createHash("sha256").update(readFileSync(file)).digest("hex");

export function modInstallDir(_cwd: string) {
  return join(
    homedir(),
    ".gamer-agent-pi",
    "terraria-modder",
    "TerrariaModder",
    "mods",
  );
}

function inputs(cwd: string) {
  const p = readPaths(cwd);
  const app = join(p.gameDir ?? "", "Terraria.app");
  const resources = join(app, "Contents", "Resources");
  const files = ["Terraria.exe", "FNA.dll", "mscorlib.dll"].map((name) =>
    join(resources, name),
  );
  if (
    process.platform !== "darwin" ||
    p.gameAssembly !== files[0] ||
    !files.every((f) => existsSync(f))
  )
    throw Error(platformError);
  return { app, files };
}

function paths(root: string) {
  const sourceDir = join(root, "source");
  const coreDll = join(
    sourceDir,
    "build/mac/TerrariaModder/core/TerrariaModder.Core.dll",
  );
  const harmony = join(root, "harmony.nupkg");
  return { sourceDir, coreDll, harmony, commit };
}

function fingerprint(root: string, cwd: string) {
  const { app, files } = inputs(cwd);
  const { sourceDir, harmony, coreDll } = paths(root);
  if (digest(harmony) !== harmonySHA || !existsSync(coreDll))
    throw Error(hashError);
  const hash = createHash("sha256");
  function visit(dir: string) {
    if (lstatSync(dir).isSymbolicLink()) throw Error(hashError);
    for (const name of readdirSync(dir).sort()) {
      if (name === "bin" || name === "obj") continue;
      const file = join(dir, name);
      const stat = lstatSync(file);
      if (stat.isSymbolicLink()) throw Error(hashError);
      hash.update(name);
      if (stat.isDirectory()) visit(file);
      else hash.update(digest(file));
    }
  }
  for (const name of ["src/Core", "macOS", "build/mac"])
    visit(join(sourceDir, name));
  for (const name of ["build-mac.sh", "run-mac.sh"])
    hash.update(digest(join(sourceDir, name)));
  return JSON.stringify([app, ...files.map(digest), hash.digest("hex")]);
}

export function modderEnvironment(cwd: string) {
  const { app } = inputs(cwd);
  const root = join(cwd, ".artifacts/modder", commit);
  const state = join(root, "ready.json");
  if (!existsSync(state)) throw Error(missingError);
  const { dotnet, signature } = JSON.parse(readFileSync(state, "utf8"));
  if (signature !== fingerprint(root, cwd)) throw Error(hashError);
  return { ...paths(root), dotnet, app };
}

async function download(url: string, file: string, sha: string) {
  await run("curl", [
    "-fsSL",
    "--max-time",
    "180",
    "--proto",
    "=https",
    url,
    "-o",
    file,
  ]);
  if (digest(file) !== sha) throw Error(hashError);
}

export async function prepareModder(cwd: string, dotnet: string) {
  const { app } = inputs(cwd);
  try {
    return modderEnvironment(cwd);
  } catch {}
  const base = join(cwd, ".artifacts/modder");
  await mkdir(base, { recursive: true });
  const dest = join(base, commit);
  const tmp = await mkdtemp(join(base, "prepare-"));
  try {
    const { sourceDir, harmony } = paths(tmp);
    const archive = join(tmp, "source.tar.gz");
    await download(
      "https://codeload.github.com/ruonanzh/terraria-modder/tar.gz/" + commit,
      archive,
      archiveSHA,
    );
    await download(
      "https://api.nuget.org/v3-flatcontainer/lib.harmony/2.4.2/lib.harmony.2.4.2.nupkg",
      harmony,
      harmonySHA,
    );
    await mkdir(sourceDir);
    await run("tar", [
      "-xzf",
      archive,
      "--strip-components=1",
      "-C",
      sourceDir,
    ]);
    const patch = (name: string, old: string, replacement: string) => {
      const file = join(sourceDir, name);
      const source = readFileSync(file, "utf8");
      if (source.split(old).length !== 2) throw Error(hashError);
      writeFileSync(
        file,
        source.replace(old, () => replacement),
      );
    };
    patch(
      "macOS/Host/MacGame.cs",
      "PluginLoader.OnContentLoaded();",
      `PluginLoader.OnContentLoaded();
        foreach (var m in PluginLoader.Mods)
            Console.WriteLine($"MINT_MOD {m.Manifest.Id} {m.Manifest.Version} {m.State}");
        Console.WriteLine("MINT_END");`,
    );
    patch(
      "run-mac.sh",
      'ln -s "$state/logs" "$core/logs"',
      'ln -s "$build/logs" "$core/logs"',
    );
    patch(
      "run-mac.sh",
      'mktemp "$state/logs/host.XXXXXXXX"',
      'mktemp "$build/logs/host.XXXXXXXX"',
    );
    await run("bash", ["build-mac.sh", "--app", app, "--harmony", harmony], {
      cwd: sourceDir,
      env: {
        ...process.env,
        PATH: dirname(dotnet) + ":" + process.env.PATH,
        DOTNET_ADD_GLOBAL_TOOLS_TO_PATH: "false",
      },
    });
    writeFileSync(
      join(tmp, "ready.json"),
      JSON.stringify({ dotnet, signature: fingerprint(tmp, cwd) }),
    );
    const old = tmp + "-old";
    if (existsSync(dest)) await rename(dest, old);
    try {
      await rename(tmp, dest);
    } catch (e) {
      if (existsSync(old)) await rename(old, dest);
      throw e;
    }
    await rm(old, { recursive: true, force: true });
    return modderEnvironment(cwd);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
