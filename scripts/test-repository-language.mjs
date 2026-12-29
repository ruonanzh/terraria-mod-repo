import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

test("published text and paths use English", () => {
  const cwd = resolve(import.meta.dirname, "..");
  const files = execFileSync("git", ["ls-files", "-z"], {
    cwd,
    encoding: "utf8",
    windowsHide: true,
  })
    .split("\0")
    .filter(Boolean);
  assert(files.includes("AGENTS.md"));
  const han = /\p{Script=Han}/u;
  const issues = [];
  for (const file of files) {
    if (han.test(file)) issues.push(file);
    const bytes = readFileSync(resolve(cwd, file));
    if (bytes.includes(0)) continue;
    const lines = bytes.toString("utf8").split("\n");
    for (const [index, line] of lines.entries()) {
      // Preserve the shared inspector's interface comments verbatim.
      if (file === "vendor/csharp-game-inspector/lib/host.ts" &&
          /^\s*\/\*\*[^*]*\*\/\s*$/.test(line)) continue;
      if (han.test(line)) issues.push(file + ":" + (index + 1));
    }
  }
  assert.deepEqual(
    issues,
    [],
    "Use English in repository files. Check " + issues.join(", "),
  );
});
