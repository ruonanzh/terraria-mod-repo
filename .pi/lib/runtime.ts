import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync } from "node:fs";
import { paths, readPaths, savePaths } from "./game-paths.ts";
import { join, isAbsolute } from "node:path";
import os from "node:os";
const run = promisify(execFile);

// A fresh CLI home triggers SDK first-run setup, including a persistent user PATH edit on Windows.
export const dotnetToolPathEnv = {
  DOTNET_ADD_GLOBAL_TOOLS_TO_PATH: "false",
} as const;

// Candidate discovery adapted from sts2-mod-repo@6a9e411 .pi/lib/dotnet.ts.
export function dotnetCandidates(): string[] {
  const bin = process.platform === "win32" ? "dotnet.exe" : "dotnet";
  const out = ["dotnet"];
  out.push(join(os.homedir(), ".dotnet", bin));
  if (process.platform === "win32") {
    out.push("C:\\Program Files\\dotnet\\dotnet.exe");
    if (process.env.LOCALAPPDATA)
      out.push(
        join(process.env.LOCALAPPDATA, "Microsoft", "dotnet", "dotnet.exe"),
      );
  } else if (process.platform === "darwin") {
    out.push("/usr/local/share/dotnet/dotnet");
  }
  return [...new Set(out)];
}
export function resolveOnPath(name: string): string | null {
  const dirs = (process.env.PATH ?? "").split(
    process.platform === "win32" ? ";" : ":",
  );
  const exts =
    process.platform === "win32"
      ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";").filter(Boolean)
      : [""];
  for (const dir of dirs) {
    if (!isAbsolute(dir)) continue;
    for (const ext of exts) {
      const p = join(dir, name + ext);
      if (existsSync(p)) return p;
    }
  }
  return null;
}

async function query(bin: string, arg: string) {
  try {
    const { stdout } = await run(bin, [arg], {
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

export async function probeDotnet(
  candidates = [
    ...new Set(
      dotnetCandidates()
        .map((bin) => (bin === "dotnet" ? resolveOnPath(bin) : bin))
        .filter((bin): bin is string => !!bin && existsSync(bin)),
    ),
  ],
  list = query,
) {
  const results = await Promise.all(
    candidates.map(async (path) => {
      const [runtime, sdks] = await Promise.all([
        list(path, "--list-runtimes"),
        list(path, "--list-sdks"),
      ]);
      return {
        path,
        rt: installed(runtime, /^Microsoft\.NETCore\.App (\d+)\./),
        sdk: installed(sdks, /^(\d+)\./),
      };
    }),
  );
  const score = (p: (typeof results)[number]) =>
    (p.rt.includes(8) ? 1000 : 0) + Math.max(0, ...p.sdk);
  return (
    results.sort((a, b) => score(b) - score(a))[0] ?? {
      path: "dotnet",
      rt: [],
      sdk: [],
    }
  );
}

export async function dotnetPath() {
  return (await probeDotnet()).path;
}
function missingDotnet(runtimes: number[], sdks: number[]) {
  const missing: string[] = [];
  if (!runtimes.includes(8)) missing.push(".NET 8 runtime");
  if (!sdks.some((v) => v >= 8)) missing.push(".NET SDK 8 or later");
  return missing;
}

export function assess(
  target: string,
  game: boolean,
  tml: boolean,
  runtimes: number[],
  sdks: number[],
  guide = false,
) {
  const missing = missingDotnet(runtimes, sdks);
  const steps: string[] = [];
  if (missing.length)
    steps.push(
      "Get " +
        missing.join(" and ") +
        " from https://dotnet.microsoft.com/download/dotnet/8.0 .",
    );
  if (!game) {
    missing.push("Terraria");
    steps.push("Locate Terraria with try_set_game_dir.");
  }
  if (target === "tml" && !tml) {
    missing.push("tModLoader");
    steps.push(
      "If necessary, install tModLoader from https://store.steampowered.com/app/1281930/ . Then run try_set_game_dir to locate tModLoader automatically. If tmlDir is still missing, ask the player for the installation directory and run set_game_dir with tmlDir.",
    );
  }
  const ready = missing.length === 0;
  const detail = JSON.stringify({
    target,
    game,
    tml,
    runtimes,
    sdks,
    missing,
    buildVerified: false,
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
export async function runtime(
  cwd: string,
  target: string,
  guide: boolean,
  probe = probeDotnet,
) {
  const { rt, sdk, path } = await probe();
  const p = readPaths(cwd);
  const checked = missingDotnet(rt, sdk).length
    ? undefined
    : paths(cwd, "check");
  const result =
    checked && !checked.ok
      ? checked
      : assess(
          target,
          checked?.ok ?? !!p.gameAssembly,
          !!p.tmlAssembly && existsSync(p.tmlAssembly),
          rt,
          sdk,
          guide,
        );
  if (target === "tml" && checked?.ok !== false)
    result.text +=
      "\nLoader: " +
      (p.tmlVersion ?? "unknown") +
      " Branch: " +
      (p.tmlBranch ?? "unknown");
  savePaths(cwd, {
    runtime: { target, rt, sdk, dotnet: path, ready: result.ok },
  });
  return result;
}
