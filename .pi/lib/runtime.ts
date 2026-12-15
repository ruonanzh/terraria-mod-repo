import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync } from "node:fs";
import { readPaths, savePaths } from "./game-paths.ts";
const run = promisify(execFile);
export function assess(
  target: string,
  game: boolean,
  tml: boolean,
  runtimes: number[],
  sdks: number[],
) {
  const ready =
    target === "pack"
      ? game
      : target === "tml"
        ? tml && runtimes.includes(8) && sdks.some((v) => v >= 8)
        : game && runtimes.includes(8) && sdks.some((v) => v >= 8);
  const detail = JSON.stringify({
    target,
    game,
    tml,
    runtimes,
    sdks,
    buildVerified: false,
  });
  return {
    ok: ready,
    text: ready
      ? "PASS: Prerequisites detected. " + detail
      : "PARTIAL: Missing prerequisites. " +
        detail +
        "\nNEXT: Check game paths and use install_runtime for guidance.",
  };
}
export async function runtime(cwd: string, target: string, guide: boolean) {
  const p = readPaths(cwd);
  async function list(arg: string) {
    try {
      const { stdout } = await run("dotnet", [arg], {
        windowsHide: true,
        timeout: 10000,
      });
      return stdout
        .split(/\r?\n/)
        .map((l) =>
          arg === "--list-sdks"
            ? l.match(/^(\d+)\./)
            : l.match(/^Microsoft\.NETCore\.App (\d+)\./),
        )
        .filter(Boolean)
        .map((m) => Number(m![1]));
    } catch {
      return [];
    }
  }
  const [rt, sdk] =
    target === "pack"
      ? [[], []]
      : await Promise.all([list("--list-runtimes"), list("--list-sdks")]);
  const result = assess(
    target,
    !!p.gameAssembly && existsSync(p.gameAssembly),
    !!p.tmlAssembly && existsSync(p.tmlAssembly),
    rt,
    sdk,
  );
  if (target === "tml")
    result.text +=
      "\nLoader: " +
      (p.tmlVersion ?? "unknown") +
      " Branch: " +
      (p.tmlBranch ?? "unknown");
  if (guide && !result.ok)
    result.text =
      result.text.split("\n")[0] +
      "\nNEXT: Locate Terraria with try_set_game_dir." +
      (target === "tml"
        ? " Install tModLoader from https://store.steampowered.com/app/1281930/ ."
        : "") +
      (target !== "pack"
        ? " Check the .NET 8 runtime and SDK at https://dotnet.microsoft.com/download/dotnet/8.0 ."
        : "") +
      " Run check_runtime again. Nothing installed.";
  savePaths(cwd, { ...p, runtime: { target, rt, sdk, ready: result.ok } });
  return result;
}
