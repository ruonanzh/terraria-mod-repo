import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const file = (name) =>
  readFileSync(join(import.meta.dirname, "../docs/game-data", name), "utf8");
function table(name) {
  const [head, ...rows] = file(name + ".tsv")
    .replace(/\r?\n$/, "")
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
    "mounts",
    "npcs",
    "projectiles",
    "tiles",
    "walls",
    "mechanisms",
    "statues",
    "tracks",
    "buffs",
    "music",
    "ui",
    "environment",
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
test("trap directions, timers and routing use saved frames and separate tick values", () => {
  const devices = table("mechanisms");
  const traps = devices.filter(row => row.tileId === "137");
  for (const item of table("items").filter(row => row.createTile === "137")) {
    const rows = traps.filter(row => row.key === item.key && row.style === item.placeStyle);
    assert.deepEqual(rows.map(r => r.variant).sort(), ["Down", "Left", "Right", "Up"]);
    assert.ok(rows.every(r => +r.frameY === +item.placeStyle * 18 && +r.cooldownTicks > 0));
  }
  const spear = traps.find(r => r.key === "SpearTrap" && r.variant === "Right");
  const timer = devices.find(r => r.key === "Timer1Second");
  assert.deepEqual([spear.frameX, spear.cooldownTicks, timer.intervalTicks], ["72", "90", "60"]);
  assert.equal(timer.cooldownTicks, "");
  assert.deepEqual(devices.filter(r => r.key === "WirePipe").map(r => +r.frameX).sort((a,b) => a-b), [0,18,36]);
  const geysers = devices.filter(r => r.key === "GeyserTrap");
  const layouts = JSON.parse(file("tile-objects.json"))["Terraria/GeyserTrap"].styles;
  assert.deepEqual(geysers.map(r => +r.frameX), layouts.map(s => s.frames[0][0][0]));
});

test("wired statues resolve to item styles and possible spawn targets", () => {
  const statues = table("statues");
  const items = table("items"), npcs = table("npcs");
  for (const s of statues) {
    const item = items.find(i => i.key === s.key);
    assert.deepEqual([s.tileId, s.style], [item.createTile, item.placeStyle]);
    if (!["SpawnNPC", "SpawnItem"].includes(s.effect)) continue;
    const targets = s.effect === "SpawnNPC" ? npcs : items;
    for (const key of s.target.split("|")) assert.ok(targets.some(r => r.key === key), s.key);
  }
  const heart = statues.find(r => r.key === "HeartStatue");
  assert.deepEqual([heart.target, heart.cooldownTicks], ["Heart", "600"]);
  assert.equal(statues.find(r => r.key === "KingStatue").effect, "TeleportNPC");
  assert.equal(statues.find(r => r.key === "BirdStatue").target.split("|").length, 3);
  assert.ok(!statues.some(r => r.key === "AngelStatue"));
});

test("track IDs identify routes, pressure plates, ends and boost directions", () => {
  const tracks = new Map(table("tracks").map(r => [+r.frame, r]));
  assert.deepEqual([tracks.get(1).left, tracks.get(1).right], ["Middle", "Middle"]);
  assert.deepEqual([tracks.get(6).left, tracks.get(6).right], ["Middle", "Top"]);
  assert.equal(tracks.get(21).type, "Pressure");
  assert.equal(tracks.get(24).end, "Bouncy");
  assert.deepEqual([tracks.get(30).boost, tracks.get(31).boost], ["Right", "Left"]);
  assert.ok(!tracks.has(36)); // Decoration, not a track.
});

test("UI states and environmental layers keep the actual resource keys", () => {
  const ui = table("ui"), env = table("environment");
  assert.deepEqual(ui.filter(r => r.control === "Hotbar" && r.state === "Selected").map(r => r.key),
    ["Images/Inventory_Back14"]);
  assert.ok(ui.some(r => r.control === "Hotbar" && r.state === "Retained" && r.key === "Images/Inventory_Back20"));
  assert.ok(ui.some(r => r.control === "Inventory" && r.key === "Images/Inventory_Back9"));
  assert.ok(ui.some(r => r.control === "Health" && r.key.endsWith("/HorizontalBars/HP_Fill")));
  const keys = group => env.filter(r => r.group === group).map(r => r.key);
  assert.deepEqual(keys("Forest 1"), [7,8,50,51,52].map(id => "Images/Background_" + id));
  assert.ok(keys("Forest 2").includes("Images/Background_7"));
  assert.ok(!keys("Forest 2").includes("Images/Background_50"));
  assert.ok(keys("Corruption").includes("Images/Misc/water_2"));
  assert.ok(keys("Corruption").includes("Images/Waterfall_3"));
  assert.ok(!keys("Corruption").includes("Images/Waterfall_2"));
  assert.ok(keys("Inferno Potion").includes("Images/FlameRing"));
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
test("vanilla items and tiles carry placement and world rendering flags", () => {
  const items = table("items");
  const tiles = table("tiles");
  assert.equal(tiles[0].solid, "true");
  assert.equal(tiles[1].solid, "true");
  assert.equal(tiles[1].frameImportant, "false");
  assert.equal(tiles[21].frameImportant, "true");
  assert.equal(items.find((i) => i.key === "WoodenChair").placeStyle, "0");
  assert.equal(items.find((i) => i.key === "ApplePieSlice").deprecated, "true");
  assert.equal(items.find((i) => i.key === "ApplePie").deprecated, "false");
  const flags = new Map(items.map((i) => [i.id, i.deprecated]));
  for (const item of table("equipment"))
    assert.equal(item.deprecated, flags.get(item.id), item.key);
});
test("vanilla furniture uses the item style and a frame pair for each cell", () => {
  const text = file("tile-objects.json").replaceAll("\r\n", "\n");
  const objects = JSON.parse(text);
  const meta = JSON.parse(file("manifest.json")).tables["tile-objects"];
  assert.equal(meta.rows, Object.keys(objects).length);
  assert.equal(meta.sha256, createHash("sha256").update(text).digest("hex"));
  assert.ok(file("INDEX.md").includes("tile-objects.json"));
  const tiles = table("tiles");
  for (const [key, obj] of Object.entries(objects)) {
    assert.equal(key, "Terraria/" + tiles[obj.id].key);
    assert.equal(String(obj.frameImportant), tiles[obj.id].frameImportant);
    for (const s of obj.styles) {
      assert.equal(s.frames.length, s.height, key);
      for (const row of s.frames) {
        assert.equal(row.length, s.width, key);
        assert.ok(
          row.every((xy) => xy.length === 2 && xy.every(Number.isInteger)),
          key,
        );
      }
    }
  }
  for (const item of table("items").filter((i) => +i.createTile >= 0)) {
    const obj = objects["Terraria/" + tiles[item.createTile].key];
    if (obj)
      assert.ok(
        obj.styles.some((s) => s.style === +item.placeStyle),
        item.key,
      );
  }
  assert.deepEqual(objects["Terraria/WorkBenches"].styles[0].frames, [
    [
      [0, 0],
      [18, 0],
    ],
  ]);
  for (const [id, style, x, y] of [
    ["Chairs", 0, 18, 0],
    ["OpenDoor", 48, 72, 648],
  ]) {
    const variants = objects["Terraria/" + id].styles.filter(
      (s) => s.style === style,
    );
    const at = (direction) =>
      variants.find((s) => s.direction === direction).frames[0][0];
    assert.deepEqual(at("PlaceRight"), [x, y]);
    assert.deepEqual(at("PlaceLeft"), [id === "Chairs" ? 0 : x + 36, y]);
  }
});
test("furniture record hints distinguish storage, signs and vanilla tile entities", () => {
  const objects = JSON.parse(file("tile-objects.json"));
  const record = (tile) => objects["Terraria/" + tile].record;
  assert.equal(record("Chairs"), undefined);
  for (const tile of ["Containers", "Containers2", "Dressers"])
    assert.deepEqual(record(tile), { kind: "Chest" });
  for (const tile of [
    "Signs",
    "Tombstones",
    "AnnouncementBox",
    "TatteredWoodSign",
  ])
    assert.deepEqual(record(tile), { kind: "Sign" });
  const entities = [
    ["TargetDummy", "TETrainingDummy"],
    ["ItemFrame", "TEItemFrame"],
    ["LogicSensor", "TELogicSensor"],
    ["DisplayDoll", "TEDisplayDoll"],
    ["WeaponsRack2", "TEWeaponsRack"],
    ["HatRack", "TEHatRack"],
    ["FoodPlatter", "TEFoodPlatter"],
    ["TeleportationPylon", "TETeleportationPylon"],
    ["DeadCellsDisplayJar", "TEDeadCellsDisplayJar"],
    ["KiteAnchor", "TEKiteAnchor"],
    ["CritterAnchor", "TECritterAnchor"],
  ];
  entities.forEach(([tile, name], type) =>
    assert.deepEqual(record(tile), { kind: "TileEntity", type, name }),
  );
});

test("music uses track IDs and only maps actual Music Box names", () => {
  const tracks = table("music");
  assert.equal(new Set(tracks.map(t => t.id)).size, tracks.length);
  assert.ok(tracks.every(t => Number(t.id) > 0 && t.key && t.key !== "Count"));
  const classic = tracks.find(t => t.key === "TitleClassic");
  assert.equal(classic.id, "6");
  const box = table("items").find(t => t.key === "MusicBoxTitle");
  assert.equal(classic.en, box.en);
  assert.equal(classic.zh, box.zh);
  if (JSON.parse(file("manifest.json")).build === "27049944") {
    assert.equal(tracks.length, 104);
    assert.deepEqual(tracks.filter(t => !t.en || !t.zh).map(t => +t.id), [28, 45, 50, 102]);
  }
});
