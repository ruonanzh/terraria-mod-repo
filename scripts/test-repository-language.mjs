import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Only the localized game names in generated tables may contain Han text.
function checkedLines(file, text) {
  const lines = text.split("\n");
  if (!/^docs\/game-data\/[a-z-]+\.tsv$/.test(file)) return lines;
  const zh = lines[0].split("\t").indexOf("zh");
  if (zh < 0) return lines;
  return lines.map((line, index) => {
    if (!index) return line;
    const fields = line.split("\t");
    fields.splice(zh, 1);
    return fields.join("\t");
  });
}

test("only generated game name columns allow localized text", () => {
  const text = "id\tzh\ten\n1\t\u706b\t\u706b";
  assert.equal(checkedLines("docs/game-data/items.tsv", text)[1], "1\t\u706b");
  assert.equal(checkedLines("docs/other.tsv", text)[1], "1\t\u706b\t\u706b");
});

test("published text and paths use English outside localized game names", () => {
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
      if (han.test(line)) issues.push(file + ":" + (index + 1));
    }
  }
  assert.deepEqual(
    issues,
    [],
    "Use English in repository files. Check " + issues.join(", "),
  );
});
