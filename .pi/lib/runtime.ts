import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { prepareModder, modderEnvironment } from "./modder-runtime.ts";
import { paths, readPaths, savePaths } from "./game-paths.ts";
import { join } from "node:path";
import { dotnetCandidates, smokeProbe } from "./probe.ts";
import os from "node:os";
export { dotnetCandidates };
const run = promisify(execFile);

// A fresh CLI home triggers SDK first-run setup, including a persistent user PATH edit on Windows.
export const dotnetToolPathEnv = {
  DOTNET_ADD_GLOBAL_TOOLS_TO_PATH: "false",
} as const;

async function query(bin: string, arg: string, cwd: string) {
  try {
    const { stdout } = await run(bin, [arg], {
      cwd,
      windowsHide: true,
      timeout: 10000,
      env: { ...process.env, ...dotnetToolPathEnv },
    });
    return stdout;
  } catch {
    return "";
  }
}

function installed(output: string, pattern: RegExp) {
  return output.split(/\r?\n/).flatMap((line) => {
    const match = line.match(pattern);
    return match ? [Number(match[1])] : [];
  });
}

async function canBuildAndRun(path: string, major: number, cwd: string) {
  const dir = await mkdtemp(join(os.tmpdir(), "terraria-sdk-"));
  const options = {
    cwd,
    windowsHide: true,
    timeout: 60000,
    env: { ...process.env, ...dotnetToolPathEnv },
  };
  try {
    const project = join(dir, "probe.csproj");
    await writeFile(
      project,
      `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup>
      <TargetFramework>net${major}.0</TargetFramework><OutputType>Exe</OutputType>
      <RollForward>Major</RollForward><UseAppHost>false</UseAppHost></PropertyGroup></Project>`,
    );
    await writeFile(join(dir, "Program.cs"), 'System.Console.Write("ok");');
    await run(
      path,
      ["build", project, "-o", join(dir, "out"), "-p:NuGetAudit=false"],
      options,
    );
    const { stdout } = await run(path, [join(dir, "out/probe.dll")], options);
    return stdout.trim() === "ok";
  } catch {
    return false;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function probeDotnet(
  candidates = dotnetCandidates().filter((path) => existsSync(path)),
  list = query,
  verify?: typeof canBuildAndRun,
  cwd = process.cwd(),
) {
  for (const path of candidates) {
    const [runtime, version] = await Promise.all([
      list(path, "--list-runtimes", cwd),
      list(path, "--version", cwd),
    ]);
    const rt = installed(runtime, /^Microsoft\.NETCore\.App (\d+)\./);
    const sdk = installed(version, /^(\d+)\.\d+\.\d+/);
    if (missingDotnet(rt, sdk).length) continue;
    if (!verify || (await verify(path, sdk[0], cwd))) return { path, rt, sdk };
  }
  return { path: "dotnet", rt: [], sdk: [] };
}

// Recheck SDK selection on every call, but only compile during setup checks.
export async function selectDotnet(cwd = process.cwd()) {
  const preferred = readPaths(cwd).runtime?.dotnet;
  const candidates = dotnetCandidates().filter((path) => existsSync(path));
  candidates.sort((a, b) => Number(b === preferred) - Number(a === preferred));
  const { path, sdk } = await probeDotnet(candidates, query, undefined, cwd);
  return { path, major: sdk[0] ?? 0 };
}

export async function dotnetPath(cwd = process.cwd()) {
  return (await selectDotnet(cwd)).path;
}
function missingDotnet(runtimes: number[], sdks: number[]) {
  return sdks.some((v) => v >= 8 && runtimes.includes(v))
    ? []
    : [".NET SDK 8 or later with a matching runtime that can build and run C#"];
}

export function assess(
  target: "pack" | "modder",
  game: boolean,
  runtimes: number[],
  sdks: number[],
  guide = false,
) {
  const missing = missingDotnet(runtimes, sdks);
  const steps: string[] = [];
  if (missing.length)
    steps.push(
      "Use an existing .NET SDK 8 or later with its matching runtime. Check PATH and global.json. If needed, get .NET 10 SDK (LTS) from https://dotnet.microsoft.com/download/dotnet/10.0 .",
    );
  if (!game) {
    missing.push("Terraria");
    steps.push("Locate Terraria with try_set_game_dir.");
  }
  const ready = missing.length === 0;
  const detail = JSON.stringify({
    target,
    game,
    runtimes,
    sdks,
    missing,
  });
  return {
    ok: ready,
    text: ready
      ? "PASS: Prerequisites detected. " + detail
      : "FAIL: Missing prerequisites. " +
        detail +
        (guide
          ? "\nNEXT: " +
            steps.join(" ") +
            " Run check_runtime with target=" +
            target +
            " after setup. This tool did not install software."
          : "\nNEXT: Use install_runtime with target " +
            target +
            " for guidance."),
  };
}
async function inspection(cwd: string, signal?: AbortSignal) {
  const probe = await smokeProbe(cwd, signal);
  if (probe === "runtime")
    return {
      ok: false,
      text: "FAIL: Missing .NET 10 runtime.\nNEXT: Check the Pi Desktop .NET runtime or use a compatible local runtime.",
    };
  if (probe === "probe")
    return {
      ok: false,
      text: "FAIL: The bundled API probe is missing or invalid.\nNEXT: Restore the workspace files and run check_runtime with target=code.",
    };
  const checked = paths(cwd, "check");
  if (!checked.ok) return checked;
  return {
    ok: true,
    text:
      "PASS: Code inspection is ready. " +
      JSON.stringify({ target: "code", runtime: 10 }),
  };
}

export async function runtime(
  cwd: string,
  target: string,
  guide: boolean,
  probe = () =>
    probeDotnet(
      undefined,
      query,
      (path, major) =>
        canBuildAndRun(path, target === "modder" ? major : 8, cwd),
      cwd,
    ),
  copyLegacySaves = false,
  signal?: AbortSignal,
) {
  if (target === "code") {
    const result = await inspection(cwd, signal);
    // The host supplies the current runtime on every call. Preserve the compiler choice.
    const previous = readPaths(cwd).runtime;
    savePaths(cwd, { runtime: { ...previous, code: { ready: result.ok } } });
    return result;
  }
  if (target !== "pack" && target !== "modder")
    throw Error("INVALID_TARGET: Choose pack, modder or code.");
  const { rt, sdk, path } = await probe();
  const p = readPaths(cwd);
  const checked = missingDotnet(rt, sdk).length
    ? undefined
    : paths(cwd, "check");
  const result =
    checked && !checked.ok
      ? checked
      : assess(target, checked?.ok ?? !!p.gameAssembly, rt, sdk, guide);
  if (target === "modder" && result.ok) {
    try {
      if (guide) await prepareModder(cwd, path);
      const env = modderEnvironment(cwd);
      result.text += "\nCore 0.4.4 " + env.commit + " " + env.coreDll;
      const { playerRuntime } = await import("./player.ts");
      const player = await playerRuntime(env, guide, copyLegacySaves);
      result.text += "\nPlayer app: " + player.app;
      if (player.legacy)
        result.text +=
          "\nOld progress: " +
          player.legacy +
          ". To continue this progress, close Terraria and request a copy into an empty player directory with copyLegacySaves=true.";
      if (copyLegacySaves) result.text += "\nCopied old progress.";
    } catch (error) {
      result.ok = false;
      result.text =
        "FAIL: " +
        result.text.slice(6) +
        "\n" +
        String(error).slice(0, 1600) +
        "\nNEXT: Close Terraria. Check the macOS game, player app and network. Run install_runtime with target=modder.";
    }
  }
  if (target === "modder" && !guide) return result;
  savePaths(cwd, {
    runtime: {
      ...p.runtime,
      dotnet: sdk.length ? path : undefined,
      [target]: { rt, sdk, dotnet: path, ready: result.ok },
    },
  });
  return result;
}
