import assert from "node:assert/strict";

export const name = "Lake Fixture";
export const seed = "lake-fixture-123";
export const width = 4200;
export const height = 1200;
export const formatVersion = 329;
const worldId = 137;

function text(value) {
  const encoded = Buffer.from(value, "utf8");
  assert.ok(encoded.length < 128);
  return Buffer.concat([Buffer.from([encoded.length]), encoded]);
}

function words(...values) {
  const buffer = Buffer.alloc(values.length * 4);
  values.forEach((value, index) => buffer.writeInt32LE(value, index * 4));
  return buffer;
}

function air(count) {
  const buffer = Buffer.from([128, 0, 0]);
  buffer.writeInt16LE(count - 1, 1);
  return buffer;
}

export function fixtureWorld({ skyblock = false, chestSlots = 2, waterCell = Buffer.from([12, 1, 96]) } = {}) {
  // Format 329 with empty optional lists and an empty world manifest.
  const headerFields = Buffer.alloc(443);
  headerFields.writeInt32LE(worldId, 24);
  headerFields.writeInt32LE(height, 44);
  headerFields.writeInt32LE(width, 48);
  headerFields[64] = Number(skyblock);
  headerFields.writeInt32LE(123, 150);
  headerFields.writeInt32LE(321, 154);
  headerFields.writeDoubleLE(299.5, 158);
  headerFields.writeDoubleLE(484.25, 166);
  const header = Buffer.concat([text(name), text(seed), headerFields]);

  const dirt = Buffer.from([2, 0]);
  const torch = Buffer.from([2, 4, 18, 0, 0, 0]);
  const stone = Buffer.from([2, 1]);
  const tiles = Buffer.concat([
    dirt, waterCell, torch, air(height - 3),
    ...Array(width - 2).fill(air(height)),
    air(height - 1), stone,
  ]);

  const chests = Buffer.concat([
    Buffer.from([1, 0]), // Slot counts are stored on each chest since v294.
    words(10, 20), text("Supplies"), words(chestSlots),
    Buffer.from([3, 0]), words(2350), Buffer.from([0]), Buffer.alloc(2 * (chestSlots - 1)),
  ]);
  const signs = Buffer.concat([Buffer.from([1, 0]), text("Welcome"), words(3, 4)]);
  const npcs = Buffer.concat([
    words(0), Buffer.from([1]), words(22), text("Guide"),
    Buffer.alloc(8), Buffer.from([0]), words(1, 2), Buffer.alloc(4),
  ]);
  const tileEntities = Buffer.concat([
    words(1), Buffer.from([7]), words(11), Buffer.from([10, 0, 20, 0]),
  ]);
  const sections = [
    header, tiles, chests, signs, npcs, tileEntities,
    Buffer.alloc(4), // Weighted pressure plates.
    Buffer.alloc(4), // Town manager.
    Buffer.alloc(12), // Bestiary.
    Buffer.alloc(1), // Creative powers.
    Buffer.concat([Buffer.from([1]), text(name), words(worldId)]),
  ];
  const count = 754;
  const sizeOffset = 26 + sections.length * 4;
  const fileFormat = Buffer.alloc(sizeOffset + 2 + Math.ceil(count / 8));
  fileFormat.writeInt32LE(formatVersion);
  fileFormat.write("relogic", 4);
  fileFormat[11] = 2;
  fileFormat.writeInt16LE(sections.length, 24);
  fileFormat.writeInt16LE(count, sizeOffset);
  for (const id of [3, 4, 14, 15, 21, 55])
    fileFormat[sizeOffset + 2 + (id >> 3)] |= 1 << (id % 8);
  let offset = fileFormat.length;
  for (const [index, section] of sections.entries()) {
    fileFormat.writeInt32LE(offset, 26 + index * 4);
    offset += section.length;
  }
  return Buffer.concat([fileFormat, ...sections]);
}
