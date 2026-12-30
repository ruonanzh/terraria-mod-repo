import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { validateWorld } from "../tools/world/validate.mjs";
import { readWld, writeWld } from "../vendor/terraria-world-file/codec.mjs";
import { fixtureWorld, height, name, width } from "./fixtures/world.mjs";

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), "world validation-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = join(dir, "your_mods", "project", "worlds", "lake");
  const manifest = join(root, "project.world.json");
  const target = join(root, "working", "world.wld");
  await mkdir(join(root, "working"), { recursive: true });
  await writeFile(
    manifest,
    JSON.stringify({
      version: 1,
      working: { wld: "working/world.wld" },
      workingHashes: { wld: "old" },
      name: "Old name",
    }),
  );
  return { manifest, target };
}

test("validation reads the current working save offline and leaves it unchanged", async (t) => {
  const { manifest, target } = await setup(t);
  for (const bytes of [fixtureWorld(), fixtureWorld({ skyblock: true })]) {
    await writeFile(target, bytes);
    const result = await validateWorld(manifest);
    assert.deepEqual(result, {
      name,
      width,
      height,
      spawn: { x: 123, y: 321 },
      warnings: [],
      hash: createHash("sha256").update(bytes).digest("hex"),
    });
    assert.deepEqual(await readFile(target), bytes);
  }
});

test("a missing file, truncation and all three invalid footer fields fail validation", async (t) => {
  const { manifest, target } = await setup(t);
  await assert.rejects(validateWorld(manifest), /missing/i);
  const input = fixtureWorld();
  await writeFile(target, input.subarray(0, -1));
  await assert.rejects(validateWorld(manifest));
  const footer = input.length - 6 - Buffer.byteLength(name);
  for (const offset of [footer, footer + 2, input.length - 4]) {
    const invalid = Buffer.from(input);
    invalid[offset] ^= 1;
    await writeFile(target, invalid);
    await assert.rejects(validateWorld(manifest), /footer/i);
  }
});

test("only complete furniture with missing or mismatched storage and entity records warns", async (t) => {
  const { manifest, target } = await setup(t);
  const input = fixtureWorld();
  const frameFlags = 26 + 4 * input.readUInt16LE(24) + 2;
  for (const id of [88, 471, 520, 724]) input[frameFlags + (id >> 3)] |= 1 << (id % 8);
  const wld = await readWld(input);
  const tiles = wld.worldTiles.tiles;
  function place(blockId, x, w, h, frameX = 0, frameY = 0) {
    for (let dx = 0; dx < w; dx++)
      for (let dy = 0; dy < h; dy++)
        tiles.setTile(x + dx, 20 + dy, { blockId, frameX: frameX + dx * 18, frameY: frameY + dy * 18 });
  }
  place(21, 10, 2, 2, 72); // Locked chest with an existing record and two slots.
  place(21, 20, 2, 2, 144); // Another locked style, absent from craftable items.
  place(55, 30, 2, 2); // Empty signs can acquire text when first read.
  place(88, 40, 3, 2);
  place(471, 50, 3, 3, 54);
  place(471, 60, 3, 2); // Incomplete.
  place(471, 70, 3, 3, 18); // Interior frame, not an origin.
  place(520, 80, 1, 1);
  place(724, 90, 1, 1, 0, 18);
  place(471, 100, 3, 3, 0, 54); // A rack origin requires frameY zero.
  wld.tileEntities.entities.push({ id: 13, type: 7, position: { x: 50, y: 20 } });
  await writeFile(target, writeWld(wld));
  assert.deepEqual((await validateWorld(manifest)).warnings, [
    { kind: "Chest", tile: "Containers", x: 20, y: 20 },
    { kind: "Chest", tile: "Dressers", x: 40, y: 20 },
    { kind: "TileEntity", tile: "WeaponsRack2", x: 50, y: 20 },
    { kind: "TileEntity", tile: "FoodPlatter", x: 80, y: 20 },
    { kind: "TileEntity", tile: "CritterAnchor", x: 90, y: 20 },
  ]);
  for (const x of [20, 40])
    wld.chests.chests.push({ position: { x, y: 20 }, maxItems: 40, items: Array(40).fill(null) });
  wld.tileEntities.entities.pop();
  for (const [x, type, id] of [
    [50, 4, 4],
    [80, 6, 1787],
  ])
    wld.tileEntities.entities.push({
      id: x,
      type,
      position: { x, y: 20 },
      item: { id, stack: 1, prefix: 0 },
    });
  wld.tileEntities.entities.push({ id: 90, type: 10, position: { x: 90, y: 20 }, itemId: 2019 });
  await writeFile(target, writeWld(wld));
  assert.deepEqual((await validateWorld(manifest)).warnings, []);
});
