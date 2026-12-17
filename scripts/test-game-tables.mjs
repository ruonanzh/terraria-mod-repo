import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { renderTables } from "./export-game-tables.mjs";

const dir = new URL("../docs/game-data/", import.meta.url);
const read = (name) =>
  readFileSync(new URL(name, dir), "utf8").replaceAll("\r\n", "\n");
const rows = (name) => {
  const [head, ...body] = read(name + ".tsv")
    .trimEnd()
    .split("\n");
  const columns = head.split("\t");
  return body.map((line) => {
    const fields = line.split("\t");
    assert.equal(fields.length, columns.length, name);
    return Object.fromEntries(
      columns.map((key, index) => [key, fields[index]]),
    );
  });
};

test("published tables match the manifest and have unique IDs", () => {
  const manifest = JSON.parse(read("manifest.json"));
  for (const name of [
    "items",
    "npcs",
    "equipment",
    "enemies",
    "bosses",
    "recipes",
    "recipe-groups",
    "buffs",
    "tiles",
    "walls",
    "projectiles",
  ])
    assert.ok(manifest.tables[name], name);
  for (const [name, meta] of Object.entries(manifest.tables)) {
    const entries = rows(name);
    assert.ok(entries.length > 0);
    assert.equal(entries.length, meta.rows);
    assert.equal(new Set(entries.map((r) => r.id)).size, entries.length);
    assert.equal(
      createHash("sha256")
        .update(read(name + ".tsv"))
        .digest("hex"),
      meta.sha256,
    );
  }
});

test("item and NPC subsets retain base game identities", () => {
  const item = rows("items").find((x) => x.key === "Heart");
  assert.equal(item.pickup, "true");
  assert.ok(item.zh && item.en);
  assert.ok(
    rows("equipment").some(
      (x) => x.key === "DemonWings" && x.accessory === "true",
    ),
  );
  assert.ok(rows("enemies").some((x) => x.key === "BlueSlime"));
  assert.ok(rows("bosses").some((x) => x.key === "EyeofCthulhu"));
  assert.ok(!rows("enemies").some((x) => x.key === "Guide"));
});

test("recipes include groups, stations, conditions and loop registrations", () => {
  const all = rows("recipes");
  const torch = all.find((x) => x.key === "Torch" && x.quantity === "3");
  assert.match(torch.groups, /Wood/);
  assert.match(torch.ingredients, /Gel/);
  assert.ok(all.some((x) => x.key === "Fake_Chest"));
  assert.ok(
    all.some(
      (x) => x.key === "SwiftnessPotion" && x.stations.includes("Bottles"),
    ),
  );
  assert.ok(
    all.some(
      (x) => x.key === "BottledWater" && x.conditions.includes("NearWater"),
    ),
  );
});

test("an incomplete export is rejected before publishing", () => {
  assert.throws(() => renderTables({ items: [] }), /incomplete/i);
});
