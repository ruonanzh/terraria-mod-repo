import test from "node:test";
import assert from "node:assert/strict";
import { encodePng, decodePng } from "../.pi/lib/art-png.ts";
import { straightAlpha } from "../tools/asset-image.ts";
import { searchAssets } from "../.pi/lib/asset-search.ts";

test("name search ranks all candidates before taking ten without pagination", async () => {
  const { default: register } =
    await import("../.pi/extensions/find-game-asset.ts");
  register({
    registerTool({ parameters }) {
      const schema = parameters.properties ?? parameters;
      assert("query" in schema);
      assert(!("page" in schema || "pageSize" in schema));
    },
  });
  const duck = "Images/Item_4032";
  const catacomb = "Images/Item_1417";
  const aliases = {
    [catacomb]: ["Catacomb"],
    ...Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [
        "Images/Item_" + i,
        ["Tackle Box " + i],
      ]),
    ),
    "Images/Item_4031": ["Roasted Bird"],
    "Images/Item_2123": ["Duck"],
    "Images/NPC_2123": ["Duck"],
    [duck]: ["RoastedDuck", "Roasted Duck", "\u70e4\u9e2d"],
  };
  const rows = Object.keys(aliases).map((key) => ({ key }));
  for (const [query, expected] of [
    ["Roasted Duck", 100],
    ["roast duck", 95],
    ["roast duck wrap", 63],
    ["Taco", 12],
    ["4032", 100],
    [duck, 100],
  ]) {
    const results = searchAssets(rows, aliases, query);
    assert.equal(results[0].score, expected, query);
    for (const [i, { score }] of results.entries()) {
      assert(Number.isInteger(score) && score >= 0 && score <= 100);
      if (i) assert(score <= results[i - 1].score);
    }
  }
  assert.equal(searchAssets(rows, aliases, "duck")[0].score, 100);
  assert.equal(
    searchAssets(rows, aliases, "duck").find((r) => r.key === duck).score,
    99,
  );
  assert(rows.every((r) => !("score" in r)));
  const search = (q, type) =>
    searchAssets(rows, aliases, q, type).map((r) => r.key);
  for (const query of [
    "roast duck",
    "roast duck wrap",
    "RoastedDuck",
    "ROASTED DUCK",
    "\u70e4\u9e2d",
  ]) {
    const results = search(query);
    assert.equal(results[0], duck);
    assert.equal(new Set(results).size, 10);
  }
  assert.equal(search("burritos").length, 10);
  assert(!search("Taco").includes(catacomb));
  assert.deepEqual(search("ducks", "npc"), ["Images/NPC_2123"]);
  assert.deepEqual(search("2123"), ["Images/Item_2123", "Images/NPC_2123"]);
  assert.deepEqual(search("Item_1"), ["Images/Item_1"]);
  assert.deepEqual(search("Images/Item_99999"), []);
  assert.deepEqual(search("99999"), []);
});

test("whole words and inflections outrank compound words and spelling guesses", () => {
  const rows = ["Iron Broadsword", "Swords", "Sword", "Sward"].map((key) => ({
    key,
  }));
  const names = Object.fromEntries(rows.map(({ key }) => [key, [key]]));
  assert.deepEqual(
    searchAssets(rows, names, "sword").map((r) => r.key),
    ["Sword", "Swords", "Iron Broadsword", "Sward"],
  );
});
test("Glow_1, zero alpha and unrecoverable channels", () => {
  const rgba = Buffer.from([13, 21, 65, 127, 0, 0, 0, 0, 190, 111, 10, 100]);
  assert.equal(straightAlpha(rgba), 1);
  assert.deepEqual(
    [...decodePng(encodePng({ width: 3, height: 1, rgba })).rgba],
    [26, 42, 131, 127, 0, 0, 0, 0, 255, 255, 26, 100],
  );
});

// Adapted from STS2 6a9e411 scripts/test-generate-2d-asset.mjs.
test("chat preview targets preserve spaces, parentheses, hashes and percent signs", async () => {
  const { previewMarkdown } = await import("../.pi/lib/asset-worker.ts");
  const path = ".preview/terraria-assets-v1/Character (Test) #1%/preview.png";
  const target =
    ".preview/terraria-assets-v1/Character%20%28Test%29%20%231%25/preview.png";
  assert.equal(
    previewMarkdown(path),
    "![Texture comparison](" +
      target +
      ")\n\n[Open texture comparison](" +
      target +
      ")",
  );
});

test("asset selection uses keys without an ID lookup", async () => {
  const { default: register } =
    await import("../.pi/extensions/find-game-asset.ts");
  let tool;
  register({
    registerTool(value) {
      tool = value;
    },
  });
  const fields = tool.parameters.properties ?? tool.parameters;
  assert.ok(!("id" in fields) && !("ids" in fields));
  for (const action of ["preview", "info", "extract", "batch"]) {
    await assert.rejects(
      tool.execute("", { action }),
      /INVALID_SELECTION: .*key/i,
    );
  }
  assert.equal((fields.keys.inner ?? fields.keys).maxItems, 200);
  assert.ok(fields.singleFrame && fields.offset);
});

test("type browsing includes numbered variants with and without a separator", () => {
  const rows = [
    "Inventory_Back",
    "Inventory_Back9",
    "Inventory_Back20",
    "Inventory_Background",
    "Inventory_Tick_On",
    "Item_1",
    "Item_10",
  ].map((k) => ({ key: "Images/" + k }));
  const byType = (type) =>
    searchAssets(rows, {}, "", type)
      .map((row) => row.key)
      .sort();
  assert.deepEqual(byType("inventory_back"), [
    "Images/Inventory_Back",
    "Images/Inventory_Back20",
    "Images/Inventory_Back9",
  ]);
  assert.deepEqual(byType("Item"), ["Images/Item_1", "Images/Item_10"]);
  assert.deepEqual(byType("Item_1"), ["Images/Item_1"]);
});
