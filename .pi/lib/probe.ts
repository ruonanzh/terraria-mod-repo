import { execFile } from "node:child_process";
import { readdirSync, realpathSync, statSync } from "node:fs";
import os from "node:os";
import { delimiter, dirname, join, isAbsolute } from "node:path";
import { promisify } from "node:util";
import type { RunAsync } from "../../vendor/csharp-game-inspector/lib/host.ts";
import {
  invalidProbeFile,
  probeDll,
} from "../../vendor/csharp-game-inspector/lib/probe.ts";

const run = promisify(execFile);

// Candidate discovery adapted from sts2-mod-repo@6a9e411 .pi/lib/dotnet.ts.
export function dotnetCandidates(): string[] {
  const bin = process.platform === "win32" ? "dotnet.exe" : "dotnet";
  const out = (process.env.PATH ?? "")
    .split(delimiter)
    .filter((dir) => isAbsolute(dir))
    .map((dir) => join(dir, bin));
  if (process.env.DOTNET_ROOT && isAbsolute(process.env.DOTNET_ROOT))
    out.push(join(process.env.DOTNET_ROOT, bin));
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

export function runtimePath() {
  const desktop = process.env.PI_DESKTOP_DOTNET;
  if (
    desktop &&
    isAbsolute(desktop) &&
    statSync(desktop, { throwIfNoEntry: false })?.isFile()
  )
    return desktop;
  for (const candidate of dotnetCandidates()) {
    try {
      const host = realpathSync(candidate);
      const frameworks = join(dirname(host), "shared", "Microsoft.NETCore.App");
      if (readdirSync(frameworks).some((name) => name.startsWith("10.")))
        return host;
    } catch {
      // Ignore missing or inaccessible installations.
    }
  }
  return "";
}

// As in tModLoader, do not pass the shell toolchain to the inspection process.
export function managedRunner(signal?: AbortSignal): RunAsync {
  return async (file, args, options) => {
    const env: NodeJS.ProcessEnv = {
      PATH: "",
      DOTNET_ROOT: dirname(file),
      DOTNET_CLI_TELEMETRY_OPTOUT: "1",
    };
    for (const key of [
      "SystemRoot",
      "TEMP",
      "TMP",
      "TMPDIR",
      "HOME",
      "USERPROFILE",
      "LANG",
    ]) {
      if (process.env[key]) env[key] = process.env[key];
    }
    if (options.env?.CSHARP_GAME_INSPECTOR_TYPE_INFO)
      env.CSHARP_GAME_INSPECTOR_TYPE_INFO =
        options.env.CSHARP_GAME_INSPECTOR_TYPE_INFO;
    return run(file, args, {
      env,
      signal,
      cwd: options.cwd,
      timeout: options.timeoutMs,
      windowsHide: true,
      maxBuffer: 64 * 1024 * 1024,
      encoding: "utf8",
    });
  };
}

export const runManaged = managedRunner();

export async function ensureProbe(cwd: string) {
  const invalid = invalidProbeFile(cwd);
  if (invalid) throw Error("PROBE_INVALID: " + invalid);
  const dll = probeDll(cwd);
  const dotnetPath = runtimePath();
  if (!dotnetPath) throw Error("DOTNET_MISSING: Missing .NET 10 runtime.");
  return { projectDir: dirname(dll), dll, dotnetPath };
}

export async function smokeProbe(cwd: string, signal?: AbortSignal) {
  const dotnet = runtimePath();
  if (!dotnet) return "runtime";
  const check = async (args: string[]) =>
    (await managedRunner(signal)(dotnet, args, { cwd, timeoutMs: 15000 }))
      .stdout;
  try {
    if (
      !/^Microsoft\.NETCore\.App 10\./m.test(await check(["--list-runtimes"]))
    )
      return "runtime";
  } catch {
    signal?.throwIfAborted();
    return "runtime";
  }
  if (invalidProbeFile(cwd)) return "probe";
  const dll = probeDll(cwd);
  try {
    const output = await check([
      dll,
      "--managed",
      dirname(dll),
      "--dll",
      "api-probe.dll",
      "--action",
      "search",
      "--target",
      "ApiProbe",
    ]);
    return /^TYPE +ApiProbe\r?$/m.test(output) ? "ready" : "probe";
  } catch {
    signal?.throwIfAborted();
    return "probe";
  }
}
