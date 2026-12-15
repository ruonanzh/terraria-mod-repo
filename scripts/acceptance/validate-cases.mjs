import { cpSync, mkdtempSync, writeFileSync, appendFileSync } from "node:fs";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
import { treeHash } from "../../.pi/lib/mod-artifacts.ts";
import register from "../../.pi/extensions/mod-lint.ts";
import { makeCases } from "../fixtures/diagnostics.mjs";
const [loader, fixtures, output] = process.argv.slice(2);
assert(
  loader && fixtures && output,
  "Pass a tML installation, fixture collection and scratch directory",
);
const cwd = mkdtempSync(join(resolve(output), "validation-"));
console.log(cwd);
const cases =
  fixtures === "--generate" ? makeCases(join(cwd, "fixtures")) : fixtures;
const tmlDir = resolve(loader);
writeFileSync(
  join(cwd, ".gamer-agent.local.json"),
  JSON.stringify({ tmlDir, tmlAssembly: join(tmlDir, "tModLoader.dll") }),
);
let tool;
register({
  registerTool(t) {
    assert.equal(t.name, "validate_mod");
    tool = t;
  },
});
for (const name of [
  "clean",
  "repair",
  "missing",
  "case",
  "extension",
  "legacy",
  "version",
  "noTooltip",
  "placeholder",
  "unclosed",
  "truncated",
  "unregistered",
]) {
  const modDir = join("your_mods", name),
    dir = join(cwd, modDir, "src/LabClay");
  cpSync(resolve(cases, name, "LabClay"), dir, { recursive: true });
  const before = treeHash(dir);
  const r = await tool.execute("case", { modDir }, undefined, undefined, {
    cwd,
  });
  assert.equal(before, treeHash(dir));
  const { ok, warnings, errors } = r.details;
  console.log(name, ok, warnings.length, errors[0]?.slice(-160));
  appendFileSync(
    join(cwd, "report.jsonl"),
    JSON.stringify({ name, before, ...r.details }) + "\n",
  );
  if (["clean", "repair", "unregistered"].includes(name))
    assert.ok(ok, r.content[0].text);
  if (["truncated", "unclosed"].includes(name)) assert.equal(ok, false);
  if (!["clean", "repair", "unregistered"].includes(name))
    assert.ok(!ok || warnings.length);
}
