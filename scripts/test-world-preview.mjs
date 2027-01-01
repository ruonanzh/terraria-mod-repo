import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { decodePng } from "../.pi/lib/art-png.ts";
import { readWld } from "../vendor/terraria-world-file/codec.mjs";
import { renderTexture } from "../tools/world/texture/render.mjs";
import { renderMap } from "../tools/world/view.ts";
import { fixtureWorld, height, width } from "./fixtures/world.mjs";

test("candidate maps use raw world dimensions and the crop centers on spawn before selection", async () => {
  const wld = await readWld(fixtureWorld({ skyblock: true }));
  const map = renderMap(wld);
  assert.deepEqual([map.x, map.y, map.width, map.height], [0, 0, width, height]);
  const whole = decodePng(map.png);
  assert.deepEqual([whole.width, whole.height], [1600, 457]);
  const x = wld.header.spawnTileX, y = wld.header.spawnTileY;
  wld.worldTiles.tiles.setTile(x, y, { blockId: 2 });
  const spawn = renderMap(wld, { x, y, width: 100, height: 80 });
  assert.deepEqual([spawn.x, spawn.y, spawn.width, spawn.height], [x - 50, y - 40, 100, 80]);
  const area = decodePng(spawn.png);
  const i = (area.width * 80 + 100) * 4;
  assert.deepEqual([...area.rgba.subarray(i, i + 4)], [23, 178, 77, 255]);
  assert.throws(() => renderMap(wld, { x }), /coordinate/i);
  assert.throws(() => renderMap(wld, { x, y: height }), /bounds/i);
});

function textureXnb(width, height, color) {
  const name = Buffer.from("Microsoft.Xna.Framework.Content.Texture2DReader");
  const body = Buffer.concat([Buffer.from([1, name.length]), name, Buffer.alloc(5), Buffer.from([1]), Buffer.alloc(20)]);
  const px = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = color(x, y);
      px.set([r, g, b, a], (y * width + x) * 4);
    }
  for (const [i, value] of [0, width, height, 1, px.length].entries()) body.writeInt32LE(value, body.length - 20 + i * 4);
  const file = Buffer.concat([Buffer.from("XNBw\x05\x00"), Buffer.alloc(4), body, px]);
  file.writeUInt32LE(file.length, 6);
  return file;
}

function drawFixture(t, id, texture, cells) {
  const root = mkdtempSync(join(tmpdir(), "world-sprite-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "Content", "Images");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(root, "Terraria.exe"), "");
  writeFileSync(join(root, ".gamer-agent.local.json"), JSON.stringify({ gameDir: root, gameAssembly: join(root, "Terraria.exe") }));
  writeFileSync(join(dir, "Tiles_" + id + ".xnb"), texture);
  const tiles = { width: 12, height: 5, getTile: (x, y) => cells[y]?.[x] ?? {} };
  const world = { header: { worldSurface: -1 }, worldTiles: { tiles }, tileEntities: { entities: [] } };
  const { image } = renderTexture(root, world, { x: 0, y: 1, width: 10, height: 3 }, 1600, true);
  return (x, y) => [...image.rgba.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 3)];
}

test("tracks draw the back route first, then the front, including decorations across crop edges", t => {
  const texture = textureXnb(144, 144, (x, y) =>
    [Math.floor(x / 18), Math.floor(y / 18), 123, x === 19 && y === 1 ? 0 : 255]);
  const track = (frameX, frameY = -1) => ({ blockId: 314, frameX, frameY });
  const pixel = drawFixture(t, 314, texture, {
    0: [track(4), track(5)],
    2: [track(1), track(1, 6), track(21), track(30), track(35), track(999),
      { ...track(1), invisibleBlock: true }, { ...track(1), actuated: true }],
    4: [track(2), track(24)],
  });
  assert.deepEqual(pixel(8, 24), [1, 0, 123]);
  assert.deepEqual(pixel(16 + 1, 17), [0, 1, 123]);
  assert.deepEqual(pixel(16 + 8, 24), [1, 0, 123]);
  assert.deepEqual(pixel(40, 24), [1, 4, 123]);
  assert.deepEqual(pixel(56, 24), [2, 3, 123]);
  assert.deepEqual(pixel(72, 24), [7, 3, 123]);
  for (const x of [88, 104, 120]) assert.deepEqual(pixel(x, 24), pixel(152, 24));
  assert.deepEqual(pixel(8, 8), [0, 6, 123]);
  assert.deepEqual(pixel(24, 8), [1, 6, 123]);
  assert.deepEqual(pixel(8, 40), [0, 7, 123]);
  assert.deepEqual(pixel(24, 40), [1, 7, 123]);
});

test("painted tracks retain different colors on the two branches of a junction", t => {
  const atlas = textureXnb(144, 144, (x, y) => [190, 60, 20, x === 19 && y === 1 ? 0 : 255]);
  const track = (frameX, blockColor, frameY = -1) => ({ blockId: 314, frameX, frameY, blockColor });
  const pixel = drawFixture(t, 314, atlas, {
    1: { 3: track(4, 9) },
    2: [track(1, 5), track(1, 5), track(1, 0, 6), track(1, 1)],
  });
  assert.deepEqual(pixel(40, 24), [190, 20, 20]);
  assert.deepEqual(pixel(33, 17), [20, 20, 190]);
});

test("furniture uses the wrapped sheet rectangle and preserves ordinary or unknown frames", t => {
  const texture = textureXnb(2048, 40, (x, y) => [x % 256, y, 14]);
  const pixel = drawFixture(t, 18, texture, {
    2: [0, 2016, 2034, 92].map(frameX => ({ blockId: 18, frameX })),
  });
  assert.deepEqual(pixel(8, 24), [8, 8, 14]);
  assert.deepEqual(pixel(24, 24), [8, 28, 14]);
  assert.deepEqual(pixel(40, 24), [26, 28, 14]);
  assert.deepEqual(pixel(56, 24), [100, 8, 14]);
});

test("local Terraria XNBs render frames, displayed items and daylight from both installation layouts", t => {
  const root = mkdtempSync(join(tmpdir(), "world-texture-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const red = [245, 12, 7], green = [24, 208, 84], blue = [12, 20, 213];
  const tiles = { width: 8, height: 4, getTile: (x, y) =>
    y ? {} : x === 0 ? { blockId: 15, frameX: 18 } : x === 1 ? { wallId: 1 } : {} };
  const wld = { header: { worldSurface: -1 }, worldTiles: { tiles }, tileEntities: { entities: [
    { type: 4, position: { x: 2, y: 0 }, item: { id: 4 } },
    { type: 6, position: { x: 6, y: 1 }, item: { id: 1787 } },
  ] } };
  const draw = bright => renderTexture(root, wld, { x: 0, y: 0, width: 8, height: 4 }, 1600, bright);
  assert.ok(draw(true).missing.includes("Tiles_15"));
  for (const [platform, directory] of [["win", ""], ["mac", "Terraria.app/Contents/Resources"]]) {
    const gameDir = join(root, platform);
    const gameAssembly = join(gameDir, directory, "Terraria.exe");
    const images = join(gameDir, directory, "Content", "Images");
    mkdirSync(images, { recursive: true });
    writeFileSync(gameAssembly, "");
    writeFileSync(join(root, ".gamer-agent.local.json"), JSON.stringify({ gameDir, gameAssembly }));
    writeFileSync(join(images, "Tiles_15.xnb"), textureXnb(34, 34, x => x < 18 ? red : green));
    writeFileSync(join(images, "Wall_1.xnb"), textureXnb(468, 180, () => blue));
    writeFileSync(join(images, "Item_4.xnb"), textureXnb(8, 8, () => green));
    writeFileSync(join(images, "Item_1787.xnb"), textureXnb(8, 24, (_, y) => y < 16 ? green : red));
    const result = draw(true);
    assert.deepEqual(result.missing, []);
    const { rgba, width } = result.image;
    const pixel = (x, y) => [...rgba.subarray((x + y * width) * 4, (x + y * width) * 4 + 3)];
    assert.deepEqual(pixel(8, 8), green);
    assert.deepEqual(pixel(24, 8), blue);
    assert.deepEqual(pixel(56, 24), green);
    assert.deepEqual(pixel(104, 30), red);
    assert.notDeepEqual(draw(false).image.rgba, rgba);
  }
});
