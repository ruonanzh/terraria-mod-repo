import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { decodePng } from "../.pi/lib/art-png.ts";
import { renderTexture } from "../tools/world/texture/render.mjs";
import { terrainScene } from "../tools/scene/terrain.mjs";
import { frameChoices } from "../tools/world/texture/frames.mjs";

test("exported framing data covers every furniture cell and matches the game manifest", () => {
  const read = (name) =>
    readFileSync(new URL("../docs/game-data/" + name + ".json", import.meta.url), "utf8").replaceAll(
      "\r\n",
      "\n",
    );
  assert.match(
    readFileSync(new URL("../docs/game-data/INDEX.md", import.meta.url), "utf8"),
    /terrain-frames\.json/,
  );
  const text = read("terrain-frames");
  const { tiles, walls, furniture } = JSON.parse(text);
  const meta = JSON.parse(read("manifest")).tables["terrain-frames"];
  assert.equal(meta.sha256, createHash("sha256").update(text).digest("hex"));
  assert.equal(
    meta.rows,
    Object.keys(tiles).length + Object.keys(walls).length + Object.keys(furniture).length,
  );
  for (const { id, styles, frameImportant } of Object.values(JSON.parse(read("tile-objects")))) {
    if (!frameImportant) continue;
    const { index, offsets } = furniture[id];
    const choices = Buffer.from(index, "base64");
    assert.equal(
      choices.length,
      styles.reduce((sum, s) => sum + s.width * s.height, 0),
    );
    assert.ok(choices.every((i) => i < offsets.length));
  }
});

test("a connected wall center uses the world position, with special wall-truncating tiles", () => {
  const wall = () => ({ wallId: 5 });
  const mixed = (x, y) => (x === 67 ? { blockId: 54 } : wall());
  assert.deepEqual(frameChoices("walls", 5, 66, 66, mixed), [
    [216, 72],
    [252, 72],
    [288, 72],
  ]);
  assert.deepEqual(frameChoices("walls", 5, 67, 66, wall), [
    [36, 36],
    [72, 36],
    [108, 36],
  ]);
  assert.equal(frameChoices("tiles", 15, 64, 64, wall), undefined);
});

function image(width, height, color = 0x112233ff) {
  const pixel = Buffer.alloc(4);
  pixel.writeUInt32BE(color);
  return { width, height, rgba: Buffer.alloc(width * height * 4).fill(pixel) };
}

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "terrain scene "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const folder = join(cwd, "Content/Images");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify({ gameDir: cwd }));
  function install(name, { width, height, rgba }) {
    const reader = Buffer.from("Microsoft.Xna.Framework.Content.Texture2DReader");
    const header = Buffer.from("XNBw\x05\x00\x00\x00\x00\x00", "binary");
    const geometry = Buffer.alloc(20);
    [0, width, height, 1, rgba.length].forEach((v, i) => geometry.writeInt32LE(v, i * 4));
    const xnb = Buffer.concat([
      header,
      Buffer.from([1, reader.length]),
      reader,
      Buffer.from([0, 0, 0, 0, 0, 1]),
      geometry,
      rgba,
    ]);
    xnb.writeInt32LE(xnb.length, 6);
    writeFileSync(join(folder, name + ".xnb"), xnb);
  }
  return { cwd, install };
}

test("world textures join diagonals, grass on dirt and coordinate-dependent walls across crop and chunk edges", (t) => {
  const { cwd, install } = fixture(t);
  const x = 64,
    y = 64;
  for (const [name, tile, expectedX, expectedY] of [
    ["Tiles_1", { blockId: 1 }, [108, 126, 144], 18],
    ["Tiles_2", { blockId: 2 }, [18, 36, 54], 0],
    ["Wall_5", { wallId: 5 }, [216, 252, 288], 36],
  ]) {
    const sheet = image(468, 270);
    for (const u of expectedX)
      for (let v = 0; v < 16; v++)
        for (let du = 0; du < 16; du++)
          sheet.rgba.writeUInt32BE(
            0xaa99ccff,
            ((expectedY + v + (tile.wallId ? 8 : 0)) * sheet.width + u + du + (tile.wallId ? 8 : 0)) * 4,
          );
    install(name, sheet);
    const getTile = (i, j) => {
      const dx = Math.abs(i - x),
        dy = j - y;
      if (dx + Math.abs(dy) > 1) return {};
      if (tile.blockId === 2 && dy !== 0) return dy > 0 ? { blockId: 0 } : {};
      return tile;
    };
    const wld = {
      header: {},
      tileEntities: { entities: [] },
      worldTiles: { tiles: { width: 128, height: 128, getTile } },
    };
    const pixel = () => renderTexture(cwd, wld, { x, y, width: 1, height: 1 }, 16, true).image.rgba;
    assert.equal(pixel().readUInt32BE(4 * (7 * 16 + 7)), 0xaa99ccff, name);
  }
});

test("changed furniture cells select an item and preserve both directions and another style", async (t) => {
  const { cwd, install } = fixture(t);
  install("Tiles_30", image(288, 270));
  const original = image(72, 2038);
  const replacement = image(72, 2038);
  const input = { cwd, key: "Images/Tiles_15", type: "furniture", original, replacement };
  replacement.rgba.writeUInt32BE(0xaabbccff, 4 * 18);
  const result = await terrainScene(input);
  assert.equal(result.itemId, 34);
  assert.equal(result.itemName, "Wooden Chair");
  assert.equal(result.directions, true);
  assert.equal(result.hasControl, true);
  assert.equal(result.style, 0);
  const [{ before, after, boxes }] = result.frames;
  assert.deepEqual(boxes, [
    [0, 0, 16, 16],
    [0, 18, 16, 18],
    [18, 0, 16, 16],
    [18, 18, 16, 18],
  ]);
  const a = decodePng(before),
    b = decodePng(after);
  assert.ok(a.width > 4 * 16 && a.height > 2 * 16);
  const changed = [];
  for (let i = 0; i < a.rgba.length; i += 4)
    if (a.rgba.readUInt32BE(i) !== b.rgba.readUInt32BE(i)) changed.push(b.rgba.readUInt32BE(i));
  assert.deepEqual(changed, [0xaabbccff]);
  replacement.rgba.writeUInt32BE(0xaabbccff, 4 * 40 * 72);
  const pair = await terrainScene(input);
  assert.deepEqual(pair.styles, { total: 68, shown: [0, 1] });
  assert.equal(pair.itemId, undefined);
  assert.equal(pair.hasControl, false);
  assert.ok(pair.frames[0].boxes.some(([, y]) => y === 40));
  for (const row of [5, 7, 9]) replacement.rgba.writeUInt32BE(0xaa2233ff, 4 * row * 40 * 72);
  const many = await terrainScene(input);
  assert.deepEqual(many.styles.shown, [0, 1, 5, 7]);
  // Four narrow styles fit the two-column card at integer 2x zoom.
  assert.ok(decodePng(many.frames[0].after).width * 2 <= 320);
  assert.ok(many.frames[0].boxes.every(([, y]) => y < 9 * 40));
  const explicit = await terrainScene({ ...input, itemId: 34 });
  assert.equal(explicit.style, 0);
  assert.equal(explicit.styles, undefined);
  assert.equal(explicit.hasControl, true);
  assert.equal(await terrainScene({ ...input, itemId: 3 }), undefined);
});

test("static samples select the first changed styles and respect the requested item", async (t) => {
  const { cwd } = fixture(t);
  const original = image(72, 144),
    replacement = image(72, 144);
  const input = { cwd, type: "furniture", key: "Images/Tiles_380", original, replacement };
  for (const row of [1, 3, 6]) replacement.rgba.writeUInt32BE(0xabcdefff, 4 * (row * 18 * 72 + 54));
  const result = await terrainScene(input);
  assert.deepEqual(result.styles, { total: 8, shown: [1, 3, 6] });
  assert.deepEqual(
    result.frames[0].boxes.map((r) => r[1]),
    [18, 54, 108],
  );
  assert.equal((await terrainScene({ ...input, itemId: 3216 })).style, 1);
});

test("terrain metadata and the support texture follow the selected tile, grass or wall", async (t) => {
  const { cwd, install } = fixture(t);
  const soil = 0x001122ff;
  install("Tiles_0", image(288, 270, soil));
  install("Tiles_59", image(288, 270, soil));
  for (const [type, key, en, soilName] of [
    ["block", "Tiles_1", "Stone Block"],
    ["block", "Tiles_147", "Snow Block"],
    ["grass", "Tiles_2", "Grass", "Dirt Block"],
    ["grass", "Tiles_60", "Jungle Grass", "Mud Block"],
    ["wall", "Wall_5", "Gray Brick Wall"],
    ["wall", "Wall_4", "Wood Wall"],
  ]) {
    const input = {
      cwd,
      type,
      key: "Images/" + key,
      original: image(468, 540),
      replacement: image(468, 540, 0x998877ff),
    };
    const scene = await terrainScene(input);
    assert.equal(scene.itemName, en);
    assert.ok(scene.itemNameZh);
    assert.equal(scene.soilName, soilName);
    const [{ before, after }] = scene.frames;
    const a = decodePng(before),
      b = decodePng(after);
    assert.ok(a.width === b.width && a.height === b.height);
    assert.ok(!a.rgba.equals(b.rgba));
    if (soilName)
      for (const img of [a, b])
        assert.equal(
          img.rgba.readUInt32BE(4 * (Math.floor(img.height / 2) * img.width + img.width / 2)),
          soil,
        );
    const off = await terrainScene({ ...input, replacement: input.original });
    assert.deepEqual(off.frames[0].after, before);
  }
});

test("a wrapped style and a single-style work station use actual drawing rectangles", async (t) => {
  const { cwd, install } = fixture(t);
  install("Tiles_30", image(288, 270));
  for (const [tile, w, h, itemId, style, x, y, box] of [
    [15, 72, 2038, 5718, 51, 36, 0, [36, 0, 16, 16]],
    [15, 72, 2038, 6116, 67, 54, 658, [54, 658, 16, 18]],
    [18, 2048, 40, 6130, 64, 288, 20, [288, 20, 16, 16]],
    [17, 54, 40, 33, 0, 0, 0, [0, 0, 16, 18]],
  ]) {
    const original = image(w, h),
      replacement = image(w, h);
    replacement.rgba.writeUInt32BE(0x443322ff, 4 * (y * w + x));
    const scene = await terrainScene({
      cwd,
      type: "furniture",
      key: "Images/Tiles_" + tile,
      original,
      replacement,
    });
    assert.equal(scene.itemId, itemId);
    assert.equal(scene.style, style);
    assert.equal(scene.hasControl, tile !== 17);
    assert.equal(scene.directions, tile === 15);
    const [view] = scene.frames;
    assert.ok(view.boxes.some((b) => b.toString() === box.toString()));
    assert.ok(!view.before.equals(view.after));
  }
});

test("missing supports, unknown sheets and incompatible scene types stay unresolved", async (t) => {
  const { cwd } = fixture(t);
  const original = image(288, 400),
    replacement = image(288, 400, 0xffaa99ff);
  for (const [type, key] of [
    ["grass", "Tiles_2"],
    ["grass", "Tiles_1"],
    ["block", "Tiles_15"],
    ["wall", "Tiles_1"],
    ["furniture", "Tiles_1"],
    ["block", "Tiles_999999"],
    ["wall", "Wall_999999"],
    ["block", "Item_34"],
  ])
    assert.equal(await terrainScene({ cwd, type, key: "Images/" + key, original, replacement }), undefined);
});

test("exported samples cover animated storage, boulders, grass on stone and non-solid tiles", () => {
  const data = JSON.parse(readFileSync(new URL("../docs/game-data/terrain-frames.json", import.meta.url)));
  for (const id of [349, 441, 468, 593, 594, 711])
    assert.ok(data.furniture[id].offsets.every(Boolean), String(id));
  assert.equal(data.soils[179], 1);
  assert.equal(data.soils[512], 38);
  for (const id of [51, 124, 213]) assert.ok(data.tiles[id] >= 0);
  const rows = readFileSync(new URL("../docs/game-data/items.tsv", import.meta.url), "utf8")
    .trim()
    .split(/\r?\n/)
    .map((s) => s.split("\t"));
  const style = rows[0].indexOf("placeStyle");
  assert.equal(rows.find((r) => r[0] === "1998")[style], "4");
  assert.equal(rows.find((r) => r[0] === "261")[style], "3");
});

test("a tile can preview a changed style without a placing item", async (t) => {
  const { cwd, install } = fixture(t);
  install("Tiles_30", image(288, 270));
  const original = image(142, 1982),
    replacement = image(142, 1982);
  replacement.rgba.writeUInt32BE(0xffcc99ff, 4 * 54 * 142);
  const result = await terrainScene({
    cwd,
    type: "furniture",
    key: "Images/Tiles_11",
    original,
    replacement,
  });
  assert.equal(result?.style, 1);
  assert.equal(result.itemId, undefined);
  assert.ok(result.itemName);
  assert.ok(!result.frames[0].before.equals(result.frames[0].after));
});

test("special furniture uses the selected sprite without cutting the sheet into tile cells", async (t) => {
  const { cwd } = fixture(t);
  for (const [id, w, h, itemId] of [
    [751, 56, 322],
    [752, 38, 36],
    [726, 20, 20],
    [380, 72, 144, 3215],
  ]) {
    const result = await terrainScene({
      cwd,
      type: "furniture",
      key: "Images/Tiles_" + id,
      itemId,
      original: image(w, h),
      replacement: image(w, h, 0xf02332ff),
    });
    assert.ok(result?.frames?.length, String(id));
    assert.ok(!result.frames[0].before.equals(result.frames[0].after));
  }
});

test("standalone planters use both end caps and beams retain their lower two rows", async (t) => {
  const { cwd } = fixture(t);
  const sample = async (id, type, w, h) =>
    (
      await terrainScene({
        cwd,
        type,
        key: "Images/Tiles_" + id,
        itemId: id === 380 ? 3215 : undefined,
        original: image(w, h),
        replacement: image(w, h, 0xee55ddff),
      })
    ).frames[0];
  const planter = await sample(380, "furniture", 72, 144);
  assert.deepEqual(planter.boxes, [[54, 0, 16, 16]]);
  const beam = decodePng((await sample(124, "block", 234, 90)).after);
  assert.equal(beam.rgba.readUInt32BE(((16 + 96 + 1) * beam.width + 24) * 4), 0xee55ddff);
});
