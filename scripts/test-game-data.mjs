import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const file = (name) =>
  readFileSync(join(import.meta.dirname, "../docs/game-data", name), "utf8");
function table(name) {
  const [head, ...rows] = file(name + ".tsv")
    .trimEnd()
    .split(/\r?\n/);
  const columns = head.split("\t");
  return rows.map((line) => {
    const fields = line.split("\t");
    return Object.fromEntries(columns.map((key, i) => [key, fields[i]]));
  });
}
test("vanilla game tables are versioned and match the export", () => {
  const manifest = JSON.parse(file("manifest.json"));
  assert.ok(manifest.game && !manifest.loader);
  for (const name of [
    "items",
    "equipment",
    "npcs",
    "projectiles",
    "tiles",
    "walls",
    "buffs",
    "asset-links",
    "asset-groups",
    "asset-frames",
  ]) {
    const rows = table(name);
    assert.ok(rows.length);
    assert.equal(rows.length, manifest.tables[name].rows);
    const bytes = file(name + ".tsv").replaceAll("\r\n", "\n");
    assert.equal(
      createHash("sha256").update(bytes).digest("hex"),
      manifest.tables[name].sha256,
    );
    assert.ok(file("INDEX.md").includes(name + ".tsv"));
  }
});
test("the asset index relates localized items, tiles, variants, accessories and mounts", () => {
  const item = (id) => table("items").find((x) => x.id === String(id));
  const chair = item(34);
  assert.ok(chair.en && chair.zh);
  assert.equal(
    table("tiles").find((x) => x.id === chair.createTile).key,
    "Chairs",
  );
  assert.ok(table("equipment").some((x) => +x.backSlot > 0 && x.zh));
  assert.ok(table("walls").some((x) => x.zh && x.en));
  const mount = item(2428);
  assert.equal(mount.mountType, "1");
  assert.ok(table("buffs").some((x) => x.id === "128" && x.zh));
  const links = table("asset-links");
  assert.ok(
    links.some(
      (x) =>
        x.sources.includes("Item_2428 Buff_128") &&
        x.textures.includes("Mount_Bunny"),
    ),
  );
  assert.ok(
    links.some(
      (x) =>
        x.sources === "NPC_22" &&
        x.textures.includes("TownNPCs/Shimmered/Guide_Default"),
    ),
  );
});
test("frame rows distinguish a representative crop from an animation's complete layout", () => {
  const frames = table("asset-frames");
  const row = (key) => frames.find((x) => x.key === "Images/" + key);
  const star = row("Item_75");
  assert.deepEqual(
    [star.frameCount, star.frameWidth, star.frameHeight, star.strideY],
    ["8", "22", "24", "26"],
  );
  assert.equal(row("Armor_Head_1").height, "56");
  assert.equal(row("Armor_Head_1").frameCount, "");
  assert.equal(
    row("NPC_32").frameCount,
    table("npcs").find((x) => x.id === "32").npcFrameCount,
  );
  if (JSON.parse(file("manifest.json")).game.includes("1.4.6.2")) {
    assert.equal(row("NPC_32").frameCount, "6");
    assert.equal(row("Projectile_266").frameCount, "12");
    assert.equal(row("Projectile_398").frameCount, "11");
    assert.equal(row("Projectile_836"), undefined); // Horizontal sheet.
    for (const id of [602, 703]) {
      const frame = row("Projectile_" + id);
      assert.equal(+frame.strideY - +frame.frameHeight, 2);
    }
  }
});
test("unknown sheets stay whole, transparent first frames are skipped and gaps are excluded", async () => {
  const { representative } = await import("./asset-frames.mjs");
  const rgba = Buffer.alloc(4 * 8 * 4);
  const image = { width: 4, height: 8, rgba };
  assert.equal(representative("Images/Item_5", image), undefined);
  assert.equal(representative("Images/Item_5", image, 2), undefined);
  rgba[2 * 4 * 4 + 3] = 255;
  rgba[5 * 4 * 4 + 3] = 255;
  const crop = representative("Images/Item_5", image, 2);
  assert.deepEqual(
    [crop.y, crop.height, crop.frameCount, crop.strideY],
    [4, 2, 2, 4],
  );
});
test("mount items link to mount layers or the shoes drawn by the player", () => {
  const linked = new Set(
    table("asset-links").flatMap((x) => x.sources.split(" ")),
  );
  const missing = table("items").filter(
    (x) => +x.mountType >= 0 && !linked.has("Item_" + x.id),
  );
  assert.deepEqual(
    missing.map((x) => x.key),
    [],
  );
});
