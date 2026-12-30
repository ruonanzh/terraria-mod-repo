import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import * as parser from "../vendor/terraria-world-file/index.mjs";

const width = 4200;
const height = 1200;
const sectionTable = 26;
const name = "Synthetic world";
const seed = "test-seed";

function worldBuffer() {
  // Version 194 uses nine section pointers, with a spare entry in the table.
  const formatHeader = Buffer.alloc(sectionTable + 10 * 4 + 2);
  formatHeader.writeInt32LE(194, 0);
  formatHeader.write("relogic", 4);
  formatHeader[11] = 2;
  formatHeader.writeInt16LE(10, 24);

  // 341 bytes is the v194 fixed header size with empty strings and lists.
  const header = Buffer.alloc(341 + name.length + seed.length);
  header[0] = name.length;
  header.write(name, 1);
  header[name.length + 1] = seed.length;
  header.write(seed, name.length + 2);
  const worldProperties = name.length + seed.length + 2 + 24;
  header.writeInt32LE(37, worldProperties);
  header.writeInt32LE(height, worldProperties + 20);
  header.writeInt32LE(width, worldProperties + 24);

  // The first tile is dirt (active ID zero). The rest of its column and
  // the remaining columns are empty and use a two-byte vertical run length.
  const tiles = Buffer.alloc(width * 3 + 2);
  tiles[0] = 2;
  for (let x = 0; x < width; x++) {
    const offset = 2 + 3 * x;
    tiles[offset] = 0x80;
    tiles.writeInt16LE(height - (x === 0 ? 2 : 1), offset + 1);
  }

  const footer = Buffer.alloc(2 + name.length + 4);
  footer[0] = 1;
  footer[1] = name.length;
  footer.write(name, 2);
  footer.writeInt32LE(37, 2 + name.length);
  const sections = [
    header,
    tiles,
    Buffer.alloc(4), // chests
    Buffer.alloc(2), // signs
    Buffer.alloc(2), // NPCs
    Buffer.alloc(4), // tile entities
    Buffer.alloc(4), // weighted pressure plates
    Buffer.alloc(4), // town manager
    footer,
  ];
  let offset = formatHeader.length;
  for (const [index, section] of sections.entries()) {
    formatHeader.writeInt32LE(offset, sectionTable + index * 4);
    offset += section.length;
  }
  return Buffer.concat([formatHeader, ...sections]);
}

async function parse(buffer) {
  const reader = await new parser.FileReader().loadFile(async (filename) => {
    assert.equal(filename, "synthetic.wld");
    return Uint8Array.from(buffer).buffer;
  }, "synthetic.wld");
  return reader.parse();
}

test("exports a reader and parses the header, active tile zero, and empty RLE runs", async () => {
  assert.deepEqual(Object.keys(parser), ["FileReader"]);
  const world = await parse(worldBuffer());
  assert.equal(world.header.mapName, name);
  assert.equal(world.header.seedText, seed);
  assert.equal(world.header.worldId, 37);
  assert.equal(world.footer.signoff3, 37);
  const { tiles } = world.worldTiles;
  assert.equal(tiles.width, width);
  assert.equal(tiles.height, height);
  assert.equal(tiles.setTile, undefined);
  assert.deepEqual(tiles.getTile(0, 0), { blockId: 0 });
  assert.deepEqual(tiles.getTile(0, height - 1), {});
  assert.deepEqual(tiles.getTile(width - 1, height - 1), {});
  assert.throws(() => tiles.getTile(0, height), /tile coordinates/i);
  assert.throws(() => tiles.getTile(0.5, 0), /tile coordinates/i);
});

test("rejects invalid section bounds, encoded string lengths, and collection lengths", async () => {
  const badPointer = worldBuffer();
  badPointer.writeInt32LE(badPointer.length + 1, sectionTable + 4);
  await assert.rejects(parse(badPointer), /section pointer/i);

  const badString = worldBuffer();
  badString.fill(0xff, badString.readInt32LE(sectionTable), badString.readInt32LE(sectionTable) + 5);
  await assert.rejects(parse(badString), /string length/i);

  const badCount = worldBuffer();
  const tileEntitiesOffset = badCount.readInt32LE(sectionTable + 5 * 4);
  badCount.writeInt32LE(0x7fffffff, tileEntitiesOffset);
  await assert.rejects(parse(badCount), /array length/i);

  const truncated = worldBuffer().subarray(0, -1);
  await assert.rejects(parse(truncated), /section bounds/i);
});

test("rejects negative runs and runs that cross a tile column boundary", () => {
  const parserUrl = new URL("../vendor/terraria-world-file/index.mjs", import.meta.url).href;
  const script = `
    import assert from "node:assert/strict";
    import { readFileSync } from "node:fs";
    import { FileReader } from ${JSON.stringify(parserUrl)};
    const fixture = readFileSync(0);
    const runOffset = fixture.readInt32LE(${sectionTable} + 4) + 3;
    for (const run of [-1, ${height}]) {
      fixture.writeInt16LE(run, runOffset);
      const reader = await new FileReader().loadFile(async () => Uint8Array.from(fixture).buffer, "synthetic.wld");
      assert.throws(() => reader.parse(), /tile run length/i);
    }
  `;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    encoding: "utf8",
    input: worldBuffer(),
    timeout: 5000,
    windowsHide: true,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});
