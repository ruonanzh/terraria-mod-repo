import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
const cwd = resolve(import.meta.dirname, "..");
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
