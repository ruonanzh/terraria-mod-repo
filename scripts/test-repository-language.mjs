import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function checkedLines(file, text) {
  const lines = text.split("\n");
  if (
    file !== "scripts/name-overrides.tsv" &&
    !/^docs\/game-data\/[a-z-]+\.tsv$/.test(file)
  )
    return lines;
  const zh = lines[0].split("\t").indexOf("zh");
  if (zh < 0) return lines;
  return lines.map((line) =>
    line
      .split("\t")
      .filter((_, i) => i !== zh)
      .join("\t"),
  );
}

test("translated names are allowed only in the game tables' zh column", () => {
  const row = "key\tzh\ten\nA\t\u706b\t\u706b";
  assert.equal(checkedLines("docs/game-data/items.tsv", row)[1], "A\t\u706b");
  assert.equal(checkedLines("docs/other.tsv", row)[1], "A\t\u706b\t\u706b");
});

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
    const lines = checkedLines(file, bytes.toString("utf8"));
    for (const [index, line] of lines.entries()) {
      // Preserve the shared inspector's interface comments verbatim.
      if (
        file === "vendor/csharp-game-inspector/lib/host.ts" &&
        /^\s*\/\*\*[^*]*\*\/\s*$/.test(line)
      )
        continue;
      if (han.test(line)) issues.push(file + ":" + (index + 1));
    }
  }
  assert.deepEqual(
    issues,
    [],
    "Use English in repository files. Check " + issues.join(", "),
  );
});
