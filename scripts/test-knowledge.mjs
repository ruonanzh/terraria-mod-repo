import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import test from "node:test";
const read = file => readFileSync(file, "utf8");
test("standalone Terraria guidance has no loader dependencies or stale recipes", () => {
  for (const path of ["AGENTS.md", "docs/INDEX.md", "README.md",
      ...readdirSync(".pi/skills").map(name => ".pi/skills/"+name+"/SKILL.md")])
    assert.doesNotMatch(read(path), /tModLoader|ModItem|game-data\/|clay_recipe|headless-test|source=tml/i, path);
  for (const path of ["tools/tml-diagnostics", "tools/headless-test", "docs/game-data", ".pi/lib/tml-build.ts"])
    assert.equal(existsSync(path), false, path);
});
test("agents can trace both project layouts to a real example and check behavior", () => {
  const guide = read("docs/INDEX.md");
  for (const name of ["mint_ping", "resource_pack"]) {
    assert.ok(guide.includes(name));
    assert.ok(existsSync("reference/example_mod/"+name));
  }
  assert.match(guide,/modder.md/);
  const skill=read(".pi/skills/terraria-modder/SKILL.md");
  for (const term of ["validate_mod", "run_mod", "manifest.json", "Loaded"]) assert.ok(skill.includes(term),term);
  assert.match(read(".pi/skills/mod-page/SKILL.md"), /isolated/i);
});
