import assert from "node:assert/strict";
import test from "node:test";
import { readWld, writeWld } from "../vendor/terraria-world-file/codec.mjs";
import { fixtureWorld } from "./fixtures/world.mjs";

const asBuffer = bytes => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

test("format 329 retains the empty world manifest, skyblock flag and per-chest capacity", async () => {
  for (const skyblock of [false, true]) {
    const input = fixtureWorld({ skyblock });
    const raw = await readWld(input);
    assert.equal(raw.fileFormatHeader.version, 329);
    assert.equal(raw.header.skyblockWorld, skyblock);
    assert.equal(raw.header.worldManifestData, "");
    assert.equal(raw.chests.chests[0].maxItems, 2);
    assert.ok(input.equals(writeWld(raw)));
    raw.header.spawnTileX++;
    raw.header.mapName = "A different name";
    const saved = await readWld(writeWld(raw));
    assert.equal(saved.header.spawnTileX, 124);
    assert.equal(saved.header.skyblockWorld, skyblock);
    assert.equal(saved.footer.signoff2, raw.header.mapName);
  }
});

test("WLD preserves format metadata and splits edited tiles out of original runs", async () => {
  const width = 4200;
  const height = 1200;
  const format = Buffer.alloc(69);
  format.writeInt32LE(194);
  format.write("relogic", 4);
  format[11] = 2;
  format.writeUInt32LE(11, 12);
  format.writeBigUInt64LE(0x200000000n, 16);
  format.writeInt16LE(10, 24);
  format.writeUInt16LE(1, 66);
  const header = Buffer.alloc(341);
  header.writeInt32LE(41, 26);
  header.writeInt32LE(height, 46);
  header.writeInt32LE(width, 50);
  const tileBytes = Buffer.alloc((width - 1) * 3 + 7);
  // Three Dirt tiles use a two-byte RLE count even though one byte would suffice.
  tileBytes.set([0x82, 0, 2, 0, 0x80, 0xac, 0x04]);
  for (let x = 1; x < width; x++) {
    const offset = 7 + (x - 1) * 3;
    tileBytes[offset] = 0x80;
    tileBytes.writeInt16LE(height - 1, offset + 1);
  }
  const chests = Buffer.from([0, 0, 40, 0]);
  const footer = Buffer.from([1, 0, 41, 0, 0, 0]);
  const sections = [header, tileBytes, chests, Buffer.alloc(2), Buffer.alloc(2),
    Buffer.alloc(4), Buffer.alloc(4), Buffer.alloc(4), footer];
  let offset = format.length;
  for (const [index, section] of sections.entries()) {
    format.writeInt32LE(offset, 26 + index * 4);
    offset += section.length;
  }
  const bytes = Buffer.concat([format, ...sections]);
  const raw = await readWld(bytes);
  assert.equal(raw.fileFormatHeader.favorite, false);
  assert.ok(asBuffer(writeWld(raw)).equals(bytes));
  raw.worldTiles.tiles.setTile(0, 1, { blockId: 0, wireRed: true });
  raw.fileFormatHeader.favorite = true;
  const output = asBuffer(writeWld(raw));
  assert.equal(output.readBigUInt64LE(16), 0x200000001n);
  const reread = await readWld(output);
  assert.deepEqual(reread.worldTiles.tiles.getTile(0, 0), { blockId: 0 });
  assert.deepEqual(reread.worldTiles.tiles.getTile(0, 1), { blockId: 0, wireRed: true });
  assert.deepEqual(reread.worldTiles.tiles.getTile(0, 2), { blockId: 0 });
  reread.header.unrecognizedField = 1;
  assert.throws(() => writeWld(reread), /unsupported WLD edit/i);
  const malformed = Buffer.from(bytes);
  malformed.writeInt16LE(height, format.length + header.length + 2);
  await assert.rejects(readWld(malformed), /tile run length/i);
});

test("WLD layer edits preserve encodable flags on an absent block or wall", async () => {
  // Water over a wall with a foreground slope stored even though the cell has no block.
  const raw = await readWld(fixtureWorld({ waterCell: Buffer.from([13, 32, 1, 96]) }));
  const { tiles } = raw.worldTiles;
  const index = tiles.index(0, 1);
  assert.equal(tiles.getSlope(index), 2);
  tiles.wallId[index] = 215;
  const edited = (await readWld(writeWld(raw))).worldTiles.tiles;
  assert.equal(edited.getSlope(index), 2);
  assert.deepEqual(edited.getTile(0, 1), { wallId: 215, liquidType: 1, liquidAmount: 96 });

  // Water without a wall, with an invisible wall coating flag in the saved record.
  const coated = await readWld(fixtureWorld({ waterCell: Buffer.from([9, 1, 1, 4, 96]) }));
  const coatedTiles = coated.worldTiles.tiles;
  assert.equal(coatedTiles.flags[index], 1 << 8);
  coatedTiles.liquidAmount[index] = 128;
  const editedCoating = (await readWld(writeWld(coated))).worldTiles.tiles;
  assert.equal(editedCoating.flags[index], 1 << 8);
  assert.deepEqual(editedCoating.getTile(0, 1), { liquidType: 1, liquidAmount: 128 });
});

test("format 329 preserves edited furniture records including the three new entity types", async () => {
  const world = await readWld(fixtureWorld());
  const { chests } = world.chests;
  const { signs } = world.signs;
  const { entities } = world.tileEntities;
  const items = Array(40).fill(null);
  items[39] = { id: 8, stack: 50, prefix: 0 };
  chests.push({ position: { x: 30, y: 10 }, items, maxItems: 40 });
  signs.push({ position: { x: 33, y: 10 }, text: "Welcome!" });
  const item = { id: 4, stack: 1, prefix: 0 };
  const slots = count => Array(count).fill(null);
  const states = [
    { npc: -1 }, { item }, { logicCheck: 1, on: true },
    { items: slots(9), dyes: slots(9), pose: 2, misc: [item] },
    { item }, { items: [null, item], dyes: slots(2) }, { item }, {},
    { item }, { itemId: 4612 }, { itemId: 2019 },
  ];
  for (const [type, payload] of states.entries()) {
    entities.push({ type, id: 20 + type, position: { x: 60 + type * 5, y: 10 }, ...payload });
  }
  const data = writeWld(world);
  const after = await readWld(data);
  assert.deepEqual(after.chests.chests, chests);
  assert.deepEqual(after.signs.signs, signs);
  assert.deepEqual(after.tileEntities.entities, entities);
  assert.ok(asBuffer(writeWld(after)).equals(data));
  after.chests.chests.pop();
  after.signs.signs.pop();
  after.tileEntities.entities.splice(1);
  assert.ok(asBuffer(writeWld(after)).equals(fixtureWorld()));
});
