import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { prepareModder, modderEnvironment } from "./modder-runtime.ts";
import { paths, readPaths, savePaths } from "./game-paths.ts";
import { smokeProbe } from "./probe.ts";
import { builderArgs, bundledReader } from "./desktop-helpers.ts";
import {
  desktopDotnet,
  desktopEnv,
  ToolchainError,
  unavailable,
} from "./desktop-dotnet.ts";

const run = promisify(execFile);

async function checkTools(cwd: string, target: string, signal?: AbortSignal) {
  const dotnet = desktopDotnet();
  const options = {
    cwd,
    signal,
    env: desktopEnv(dotnet),
    timeout: 15000,
    windowsHide: true,
  };
  const { stdout } = await run(dotnet, ["--list-runtimes"], options).catch(
    () => {
      signal?.throwIfAborted();
      throw unavailable(".NET runtime");
    },
  );
  if (!/^Microsoft\.NETCore\.App 10\./m.test(stdout))
    throw unavailable(".NET runtime");
  if (target === "pack") {
    bundledReader(cwd);
    return;
  }
  // Resolves Roslyn and the precompiled helper without building the game or a mod.
  await run(dotnet, [...builderArgs(cwd), "--help"], options).catch(() => {
    signal?.throwIfAborted();
    throw unavailable("Roslyn");
  });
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

async function checkSetup(
  cwd: string,
  target: string,
  guide: boolean,
  copyLegacySaves: boolean,
  signal?: AbortSignal,
) {
  if (target === "code") return inspection(cwd, signal);
  if (target !== "pack" && target !== "modder")
    throw Error("INVALID_TARGET: Choose pack, modder or code.");
  const checked = paths(cwd, "check");
  if (!checked.ok) return checked;
  try {
    await checkTools(cwd, target, signal);
    if (target === "pack")
      return { ok: true, text: "PASS: Resource Pack tools are ready." };
    const env = guide
      ? await prepareModder(cwd, signal)
      : modderEnvironment(cwd);
    const { playerRuntime } = await import("./player.ts");
    const player = await playerRuntime(env, guide, copyLegacySaves);
    let text = "PASS: TerrariaModder is ready.";
    text += "\nCore 0.4.4 " + env.commit + " " + env.coreDll;
    text += "\nPlayer app: " + player.app;
    if (player.legacy)
      text +=
        "\nOld progress: " +
        player.legacy +
        ". To continue this progress, close Terraria and request a copy into an empty player directory with copyLegacySaves=true.";
    if (copyLegacySaves) text += "\nCopied old progress.";
    return { ok: true, text };
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof ToolchainError)
      return { ok: false, text: error.message };
    return {
      ok: false,
      text:
        "FAIL: " +
        String(error).slice(0, 1600) +
        "\nNEXT: Close Terraria. Check the macOS game, player app and network. Run install_runtime with target=modder.",
    };
  }
}

export async function runtime(
  cwd: string,
  target: string,
  guide: boolean,
  copyLegacySaves = false,
  signal?: AbortSignal,
) {
  const result = await checkSetup(cwd, target, guide, copyLegacySaves, signal);
  if (target !== "modder" || guide) {
    const previous = readPaths(cwd).runtime;
    savePaths(cwd, {
      runtime: { ...previous, [target]: { ready: result.ok } },
    });
  }
  return result;
}
