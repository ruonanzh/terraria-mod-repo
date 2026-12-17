import { dotnetToolPathEnv, dotnetPath } from "./runtime.ts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { rmSync } from "node:fs";

export function checkManifest(text: string) {
  const warnings: string[] = [];
  const refs = new Map<string, string>();
  const version = /^\d+\.\d+(?:\.\d+){0,2}$/;
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    const match = line.match(
      /^\s*(version|modReferences|weakReferences|dllReferences)\s*=\s*(.*?)\s*$/,
    );
    if (!match) continue;
    const [, field, value] = match;
    const at = "build.txt:" + (i + 1) + " ";
    if (field === "version") {
      if (!version.test(value)) warnings.push(at + "check version " + value);
      continue;
    }
    for (const item of value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)) {
      const [name, v, ...extra] = item.split("@");
      if (!name || extra.length || (v !== undefined && !version.test(v)))
        warnings.push(at + "check reference version " + item);
      if (refs.has(name))
        warnings.push(
          at +
            "duplicate reference " +
            name +
            " in " +
            refs.get(name) +
            " and " +
            field,
        );
      refs.set(name, field);
      if (field === "modReferences")
        warnings.push(
          at +
            "required dependency " +
            item +
            " must be available to the isolated build",
        );
    }
  }
  return warnings;
}

const run = promisify(execFile);
const builds = new Map<string, Promise<string>>();
async function prepare(tmlDir: string) {
  const dependencies = JSON.parse(
    await readFile(join(tmlDir, "tModLoader.deps.json"), "utf8"),
  );
  const pkg = Object.keys(dependencies.libraries).find((s) =>
    /^hjson\/\d+\.\d+\.\d+$/i.test(s),
  );
  if (!pkg) throw Error("HJSON_DEPENDENCY: Check tModLoader.deps.json");
  const runtime = Object.values<any>(dependencies.targets).find(
    (t) => t[pkg]?.runtime,
  )?.[pkg].runtime;
  const dll = Object.keys(runtime ?? {}).find((s) =>
    /^lib\/[\w.]+\/Hjson\.dll$/.test(s),
  );
  if (!dll) throw Error("HJSON_DEPENDENCY: Check Hjson runtime library");
  const dir = await mkdtemp(join(tmpdir(), "tml-check-"));
  process.once("exit", () => {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* A running child may still hold the DLL. */
    }
  });
  const src = fileURLToPath(
    new URL("../../tools/tml-diagnostics/", import.meta.url),
  );
  for (const f of ["check.csproj", "Program.cs", "LocalizationChecks.cs"])
    await copyFile(join(src, f), join(dir, f));
  await copyFile(
    join(tmlDir, "Libraries", pkg.toLowerCase(), dll),
    join(dir, "Hjson.dll"),
  );
  try {
    await run(await dotnetPath(), ["build", "check.csproj", "-o", "out"], {
      cwd: dir,
      windowsHide: true,
      env: {
        ...process.env,
        ...dotnetToolPathEnv,
        DOTNET_CLI_HOME: dir,
        DOTNET_CLI_TELEMETRY_OPTOUT: "1",
      },
    });
  } catch (e) {
    throw Error(
      "DIAGNOSTIC_BUILD: Check the .NET SDK. " +
        ((e as any).stdout || String(e)),
    );
  }
  return join(dir, "out", "check.dll");
}

export type ItemBinding = { key: string } & (
  | { kind: "static" | "food" }
  | { kind: "animation"; ticksPerFrame: number; frames: number; world: boolean }
);

export async function diagnose(
  root: string,
  list: string[],
  tmlDir: string,
): Promise<{
  warnings: string[];
  errors: string[];
  itemBindings: ItemBinding[];
}> {
  const warnings = checkManifest(
    await readFile(join(root, "build.txt"), "utf8"),
  );
  if (!list.some((f) => /\.(cs|hjson)$/i.test(f)))
    return { warnings, errors: [], itemBindings: [] };
  if (!builds.has(tmlDir))
    builds.set(
      tmlDir,
      prepare(tmlDir).catch((e) => {
        builds.delete(tmlDir);
        throw e;
      }),
    );
  const helper = await builds.get(tmlDir)!;
  const cwd = await mkdtemp(join(tmpdir(), "tml-files-"));
  try {
    await writeFile(
      join(cwd, "files.json"),
      JSON.stringify(list.map((f) => f.replaceAll("\\", "/"))),
    );
    const { stdout } = await run(await dotnetPath(), [helper, resolve(root)], {
      cwd,
      env: { ...process.env, ...dotnetToolPathEnv },
      windowsHide: true,
    });
    const result = JSON.parse(stdout);
    return {
      warnings: warnings.concat(result.warnings),
      errors: result.errors,
      itemBindings: result.itemBindings,
    };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
