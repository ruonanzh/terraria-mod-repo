import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function example(dir, id, name) {
  const base = new URL(`../reference/example_mod/${dir}/modder/`, import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL("manifest.json", base)));
  assert.equal(manifest.id, id);
  assert.equal(manifest.entry_dll, name + ".dll");
  const code = readFileSync(new URL(name + ".cs", base), "utf8");
  assert.match(code, /RegisterRecipe\(new RecipeDefinition/);
  assert.match(code, /Ingredients = \{ \{ "2", 7 \} \}/);
  assert.match(code, /ResultStack = 1\b/);
  assert.doesNotMatch(code, /Station\s*=/);
  return { base, code };
}

test("Mint Blade keeps its save key and packages its own texture", () => {
  const { base, code } = example("mint_blade", "mint-blade", "MintBlade");
  assert.match(code, /Key = "blade"[\s\S]*fullId = Id \+ ":" \+ Key[\s\S]*RegisterItem\(Key,[\s\S]*Result = fullId/);
  assert.match(code, /Damage = 17\b/);
  assert.match(code, /MaxStack = 1\b/);
  const [, path] = code.match(/Texture = "(assets\/MintBlade.png)"/);
  const png = readFileSync(new URL(path, base));
  assert.equal(png.readUInt32BE(16), 32);
  assert.equal(png.readUInt32BE(20), 32);
});

test("Clay recipe uses vanilla items only", () => {
  const { code } = example("clay_recipe", "clay-recipe", "ClayRecipe");
  assert.match(code, /Result = "133"/);
  assert.doesNotMatch(code, /RegisterItem|ItemDefinition/);
});
