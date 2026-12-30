import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
const cwd = resolve(import.meta.dirname, "..");
// In a developer checkout, use the same tools that Desktop injects into Agent Host.
const core = resolve(
  cwd,
  "../pi-desktop/build/toolchains/core",
  process.platform + "-" + process.arch,
);
process.env.PI_DESKTOP_DOTNET ??= resolve(
  core,
  "dotnet",
  process.platform === "win32" ? "dotnet.exe" : "dotnet",
);
process.env.PI_DESKTOP_CSC ??= resolve(core, "roslyn/csc.dll");
const tests = readdirSync(import.meta.dirname)
  .filter((f) => /^(test-.*|.*\.test)\.mjs$/.test(f))
  .map((f) => "scripts/" + f);
if (!tests.length) throw Error("No tests found");
for (const args of [
  ["scripts/check-doc-refs.mjs"],
  ["scripts/check-prompt-standard-en.mjs"],
  ["scripts/dev-harness.mjs", ".pi/extensions/check-game-paths.ts"],
  ["--test", ...tests],
]) {
  const r = spawnSync(process.execPath, args, {
    cwd,
    stdio: "inherit",
    windowsHide: true,
  });
  if (r.error) throw r.error;
  if (r.status !== 0) process.exitCode = 1;
}
