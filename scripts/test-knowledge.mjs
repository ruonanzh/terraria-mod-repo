import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import test from "node:test";
const read = file => readFileSync(file, "utf8");
test("standalone Terraria guidance has no loader dependencies or stale recipes", () => {
  for (const path of ["AGENTS.md", "docs/INDEX.md", "README.md",
      ...readdirSync(".pi/skills").map(name => ".pi/skills/"+name+"/SKILL.md")])
    assert.doesNotMatch(read(path), /tModLoader|ModItem|game-data\/|clay_recipe\/src\/|headless-test|source=tml/i, path);
  for (const path of ["tools/tml-diagnostics", "tools/headless-test", "docs/game-data", ".pi/lib/tml-build.ts"])
    assert.equal(existsSync(path), false, path);
});
test("agents can trace both project layouts to a real example and check behavior", () => {
  const guide = read("docs/INDEX.md");
  for (const name of ["mint_ping", "resource_pack", "mint_blade", "clay_recipe"]) {
    assert.ok(guide.includes(name));
    assert.ok(existsSync("reference/example_mod/"+name));
  }
  assert.match(guide,/modder.md/);
  const skill=read(".pi/skills/terraria-modder/SKILL.md");
  for (const term of ["validate_mod", "run_mod", "manifest.json", "Loaded"]) assert.ok(skill.includes(term),term);
  assert.match(read(".pi/skills/mod-page/SKILL.md"), /isolated/i);
});
test("creation and runtime guidance route to item and recipe checks", () => {
  for (const entry of ["mod-creator", "terraria-modder"]) {
    const guide = read(`.pi/skills/${entry}/SKILL.md`);
    for (const name of ["item", "recipe"])
      assert.ok(guide.includes(`../${name}/SKILL.md`), entry + " -> " + name);
  }
  const item = read(".pi/skills/item/SKILL.md");
  assert.match(item, /mint-blade:blade/);
  assert.match(item, /RegisterItem/);
  assert.match(item, /inventory and another in a chest/);
  const recipe = read(".pi/skills/recipe/SKILL.md");
  assert.match(recipe, /RegisterRecipe/);
  assert.match(recipe, /run it alone first/i);
  assert.match(recipe, /near and away/);
});
