import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import test from "node:test";
const read = file => readFileSync(file, "utf8");
test("standalone Terraria guidance has no loader dependencies or stale recipes", () => {
  for (const path of ["AGENTS.md", "docs/INDEX.md", "README.md",
      ...readdirSync(".pi/skills").map(name => ".pi/skills/"+name+"/SKILL.md")])
    assert.doesNotMatch(read(path), /tModLoader|ModItem|clay_recipe\/src\/|headless-test|source=tml/i, path);
  for (const path of ["tools/tml-diagnostics", "tools/headless-test", ".pi/lib/tml-build.ts"])
    assert.equal(existsSync(path), false, path);
});
test("agents can trace both project layouts to a real example and check behavior", () => {
  const guide = read("docs/INDEX.md");
  for (const name of ["mint_ping", "resource_pack", "mint_blade", "clay_recipe"]) {
    assert.ok(guide.includes(name));
    assert.ok(existsSync("reference/example_mod/"+name));
  }
  assert.match(guide,/modder.md/);
  assert.ok(guide.includes("game-data/INDEX.md"));
  const creator = read(".pi/skills/mod-creator/SKILL.md");
  for (const term of ["validate_mod", "run_mod", "Loaded"]) assert.ok(creator.includes(term), term);
  assert.match(read(".pi/skills/mod-page/SKILL.md"), /isolated/i);
});
test("one coding guide preserves the gameplay examples and points to inspection", () => {
  const creator = read(".pi/skills/mod-creator/SKILL.md");
  const coding = read(".pi/skills/terraria-modder/SKILL.md");
  for (const guide of [read("AGENTS.md"), creator, read("docs/INDEX.md")]) {
    assert.ok(guide.includes("terraria-modder/SKILL.md"));
    assert.ok(guide.includes("game-inspector/SKILL.md"));
  }
  for (const sample of ["mint_ping", "mint_blade", "clay_recipe"])
    assert.ok(coding.includes(`reference/example_mod/${sample}/modder/`));
  for (const term of ["manifest.json", "mint-blade:blade", "RegisterItem", "RegisterRecipe", "OnContentReady"])
    assert.ok(coding.includes(term), term);
  assert.match(coding, /docs\/modder\.md/);
  const checks = read("docs/modder.md");
  assert.match(checks, /inventory and.*chest/i);
  assert.match(checks, /Clay Recipe alone/i);
  assert.match(checks, /WorkBenches/);
});

test("coding queries name the inspector and distinguish game and Core sources", () => {
  const guide = read(".pi/skills/terraria-modder/SKILL.md");
  const sources = new Set();
  for (const block of guide.matchAll(/^```json\r?\n([\s\S]*?)\r?\n```/gm)) {
    const label = guide.slice(0, block.index).trimEnd().split(/\r?\n/).at(-1);
    assert.match(label, /^`inspect_game_(api|code)`$/);
    const query = JSON.parse(block[1]);
    sources.add(query.source);
  }
  assert.deepEqual(sources, new Set(["vanilla", "modder"]));
});
