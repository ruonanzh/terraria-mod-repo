import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  writeFileSync,
} from "node:fs";
import { cp, mkdtemp, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { files, requirePlain, treeHash } from "./mod-artifacts.ts";
import { checkLab } from "./modder-run.ts";

const run = promisify(execFile);
const marker = ".terraria-modder";
const executable = "Contents/MacOS/TerrariaModder";

export async function withPlayerClosed<T>(
  root: string,
  change: () => Promise<T>,
) {
  requirePlain(dirname(root));
  requirePlain(root);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const lock = join(root, ".updating");
  mkdirSync(lock);
  try {
    checkLab(join(root, "player"));
    return await change();
  } finally {
    rmdirSync(lock);
  }
}

export async function withModderPlayer<T>(
  change: (player: string) => Promise<T>,
) {
  if (process.platform !== "darwin")
    throw Error("MODDER_PLATFORM: Requires macOS and Terraria.app with FNA.");
  const root = join(homedir(), ".gamer-agent-pi", "terraria-modder");
  return withPlayerClosed(root, async () => {
    // checkLab has accepted an existing profile or a new, empty directory.
    // Initialize new profiles as run-mac.sh does before adding any files.
    const player = join(root, "player");
    const version = join(player, ".mintlab/version");
    if (!requirePlain(version)) {
      mkdirSync(dirname(version), { recursive: true, mode: 0o700 });
      writeFileSync(version, "1\n", { flag: "wx" });
    }
    return change(player);
  });
}

export async function copyProgress(root: string) {
  const data = join(root, "data"),
    player = join(root, "player");
  checkLab(data);
  if (
    !requirePlain(join(data, ".mintlab/version")) ||
    (requirePlain(player) && readdirSync(player).length)
  )
    throw Error("INVALID_LAB: " + player);
  const tmp = await mkdtemp(join(root, ".progress-"));
  try {
    for (const name of [
      "Players",
      "Worlds",
      "TerrariaModder/players",
      ".mintlab/mod-data",
      ".mintlab/version",
    ]) {
      const from = join(data, name),
        to = join(tmp, name);
      if (!requirePlain(from)) continue;
      if (
        name !== ".mintlab/version" &&
        files(from).some((f) =>
          /\.(tmp|pending|journal|saving|terrariamodder-transaction)(\.|$)|\.(writing|capturing)-/i.test(
            f,
          ),
        )
      )
        throw Error("INVALID_LAB: " + from);
      mkdirSync(dirname(to), { recursive: true });
      await cp(from, to, { recursive: true });
      if (name !== ".mintlab/version" && treeHash(from) !== treeHash(to))
        throw Error("INVALID_LAB: " + from);
    }
    checkLab(data);
    await rename(tmp, player);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

function owned(dir: string) {
  if (!requirePlain(dir)) return false;
  if (
    !requirePlain(join(dir, marker))?.isFile() ||
    readFileSync(join(dir, marker), "utf8") !== "1"
  )
    throw Error("PLAYER_APP_OCCUPIED: " + dir);
  return true;
}

type Environment = { sourceDir: string; commit: string; app: string };
export async function playerRuntime(
  env: Environment,
  install: boolean,
  migrate = false,
  home = homedir(),
) {
  const base = join(home, ".gamer-agent-pi"),
    root = join(base, "terraria-modder"),
    apps = join(home, "Applications"),
    app = join(apps, "TerrariaModder.app"),
    runtime = join(root, "runtime/mac"),
    old = join(root, "data");
  for (const path of [base, root, apps, dirname(runtime)]) requirePlain(path);
  const result = {
    app,
    legacy: lstatSync(old, { throwIfNoEntry: false })?.isDirectory()
      ? old
      : undefined,
  };
  const targets = [runtime, app];
  const present = targets.map(owned);
  function verify(dir: string, bundle: string) {
    const record = join(dir, "ready.json");
    const exe = join(bundle, executable);
    const metadata = (directory: string, application: string) =>
      JSON.stringify({
        game: env.app,
        commit: env.commit,
        app: treeHash(application),
        runtime: treeHash(
          directory,
          files(directory).filter((name) => name !== "ready.json"),
        ),
      });
    if (
      !requirePlain(exe)?.isFile() ||
      !(requirePlain(exe)!.mode & 0o100) ||
      !requirePlain(join(bundle, "Contents/Info.plist"))?.isFile() ||
      !requirePlain(
        join(dir, "build/mac/TerrariaModder/core/TerrariaModder.Core.dll"),
      )?.isFile()
    )
      throw Error("MODDER_INTEGRITY: " + dir);
    const expected = metadata(dir, bundle);
    if (dir !== runtime) writeFileSync(record, expected, { flag: "wx" });
    if (
      !requirePlain(record)?.isFile() ||
      readFileSync(record, "utf8") !== expected
    )
      throw Error("MODDER_INTEGRITY: " + dir);
  }
  if (!install) {
    if (!present.every(Boolean)) throw Error("PLAYER_APP_MISSING: " + app);
    verify(runtime, app);
    return result;
  }
  return withPlayerClosed(root, async () => {
    for (const dir of [apps, dirname(runtime)])
      mkdirSync(dir, { recursive: true });
    const tmp = await mkdtemp(join(root, ".deploy-"));
    const staged = [join(tmp, "mac"), join(tmp, "TerrariaModder.app")];
    const [dir, bundle] = staged;
    const backups: string[] = [],
      placed: string[] = [];
    try {
      for (const name of [
        "run-mac.sh",
        "build/mac/MintLab.exe",
        "build/mac/TerrariaModder/core",
      ]) {
        const out = join(dir, name);
        mkdirSync(dirname(out), { recursive: true });
        await cp(join(env.sourceDir, name), out, { recursive: true });
      }
      await run("/bin/bash", [
        join(env.sourceDir, "macOS/create-player-app.sh"),
        bundle,
        runtime,
        env.app,
        root,
      ]);
      for (const path of staged)
        writeFileSync(join(path, marker), "1", { flag: "wx" });
      verify(dir, bundle);
      try {
        for (const [i, target] of targets.entries()) {
          if (owned(target)) {
            await rename(target, join(tmp, "old-" + i));
            backups.push(target);
          }
          await rename(staged[i], target);
          placed.push(target);
        }
        verify(runtime, app);
        if (migrate) await copyProgress(root);
      } catch (e) {
        for (const target of placed.reverse())
          await rename(target, staged[targets.indexOf(target)]);
        while (backups.length) {
          const target = backups.at(-1)!;
          await rename(join(tmp, "old-" + targets.indexOf(target)), target);
          backups.pop();
        }
        throw e;
      }
      backups.length = 0;
      return result;
    } finally {
      if (!backups.length) await rm(tmp, { recursive: true, force: true });
    }
  });
}
