import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { loadWorld } from "../tools/world/world.mjs";
import { readWld, writeWld } from "../vendor/terraria-world-file/codec.mjs";
import { fixtureWorld, formatVersion, height, name, seed, width } from "./fixtures/world.mjs";

async function makeDirectory(t) {
  const directory = await mkdtemp(join(tmpdir(), "world-data-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

test("reads a candidate and its vanilla IDs without changing the world", async (t) => {
  const directory = await makeDirectory(t);
  const worldPath = join(directory, "world.wld");
  const bytes = fixtureWorld({ chestSlots: 3 });
  await writeFile(worldPath, bytes);

  const world = await loadWorld(directory);
  assert.equal(world.name, name);
  assert.equal(world.seed, seed);
  assert.deepEqual([world.width, world.height], [width, height]);
  assert.deepEqual(world.spawn, { x: 123, y: 321 });
  assert.equal(world.surface, 299.5);
  assert.equal(world.rockLayer, 484.25);
  assert.equal(world.raw.fileFormatHeader.version, formatVersion);
  assert.equal(world.chests, world.raw.chests.chests);
  assert.equal(world.signs, world.raw.signs.signs);
  assert.equal(world.npcs, world.raw.NPCs.townNPCs);
  assert.equal(world.tileEntities, world.raw.tileEntities.entities);
  assert.deepEqual(world.chests[0], {
    name: "Supplies",
    position: { x: 10, y: 20 },
    maxItems: 3,
    items: [{ id: world.itemIds.RecallPotion, stack: 3, prefix: 0 }, null, null],
  });
  assert.deepEqual(world.signs[0], { text: "Welcome", position: { x: 3, y: 4 } });
  assert.equal(world.npcs[0].name, "Guide");
  assert.equal(world.tileEntities[0].id, 11);
  assert.equal(world.tileIds.LivingWood, 191);
  assert.equal(world.wallIds.Stone, 1);
  assert.deepEqual(world.getTile(0, 0), { blockId: world.tileIds.Dirt });
  assert.deepEqual(world.getTile(0, 1), { wallId: 1, liquidAmount: 96, liquidType: 1 });
  assert.deepEqual(world.getTile(0, 2), { blockId: world.tileIds.Torches, frameX: 18 });
  assert.deepEqual(world.getTile(1, 0), {});
  assert.deepEqual(world.getTile(width - 1, height - 1), { blockId: world.tileIds.Stone });
  for (const [x, y] of [[-1, 0], [0, -1], [width, 0], [0, height], [0.5, 0], [0, NaN]]) {
    assert.throws(() => world.getTile(x, y), RangeError);
  }
  assert.deepEqual(await readFile(worldPath), bytes);
});

test("reports invalid files and leaves candidate selection explicit", async (t) => {
  const directory = await makeDirectory(t);
  const wrongExtension = join(directory, "world.txt");
  const badSave = join(directory, "Broken.WLD");
  await writeFile(wrongExtension, "plain text");
  await writeFile(badSave, "not a world");

  await assert.rejects(loadWorld(wrongExtension), /\.wld/i);
  await assert.rejects(loadWorld(badSave), /invalid/i);
  await assert.rejects(loadWorld(directory), { code: "ENOENT" });
  await assert.rejects(loadWorld(""), TypeError);
});

test("the furniture example saves facing chairs and a table with the vanilla frames", async (t) => {
  const directory = await makeDirectory(t);
  const root = join(directory, "your_mods", "inn", "worlds", "lake");
  const manifest = join(root, "project.world.json");
  const path = join(root, "working", "world.wld");
  await mkdir(join(root, "working"), { recursive: true });
  await writeFile(manifest, JSON.stringify({ version: 1, working: { wld: "working/world.wld" } }));
  const raw = await readWld(fixtureWorld());
  const tiles = raw.worldTiles.tiles;
  for (let x = 20; x < 25; x++) tiles.setTile(x, 30, { blockId: 1 });
  tiles.setTile(20, 28, { wallId: 1, wireRed: true });
  await writeFile(path, writeWld(raw));
  execFileSync(process.execPath, ["tools/world/examples/place-furniture.mjs", manifest, "20", "30"], {
    cwd: join(import.meta.dirname, ".."), windowsHide: true,
  });
  const world = await loadWorld(path);
  const { Chairs, Tables } = world.tileIds;
  for (const [dx, blockId, frameX] of [[0, Chairs, 18], [1, Tables, 0], [2, Tables, 18], [3, Tables, 36], [4, Chairs, 0]]) {
    for (const dy of [0, 1]) {
      const tile = world.getTile(20 + dx, 28 + dy);
      assert.deepEqual([tile.blockId, tile.frameX ?? 0, tile.frameY ?? 0], [blockId, frameX, dy * 18]);
    }
  }
  assert.equal(world.getTile(20, 28).wallId, 1);
  assert.equal(world.getTile(20, 28).wireRed, true);
  assert.deepEqual(world.getTile(20, 30), { blockId: world.tileIds.Stone });
  assert.deepEqual(world.getTile(25, 29), {});
});
