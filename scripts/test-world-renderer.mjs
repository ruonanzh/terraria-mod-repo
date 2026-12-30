import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { Worker } from "node:worker_threads";

const width = 4200;
const height = 1200;
const sectionTable = 26;
const name = "Synthetic world";
const seed = "test-seed";
const spawn = { x: 2062, y: 171 };
const namedChest = "\u7269\u8d44";
const catalogIds = (filename) => readFileSync(new URL(`../docs/game-data/${filename}.tsv`, import.meta.url), "utf8")
  .trimEnd().split(/\r?\n/).slice(1).map((row) => Number(row.split("\t", 1)[0]));

const chestMarkers = [
  { x: 2, y: 0, width: 2, height: 2, tileType: 21, style: 2 },
  { x: 4, y: 0, width: 3, height: 2, tileType: 88, style: 63 },
  { x: 7, y: 0, width: 2, height: 2, tileType: 467, style: 1 },
];

function chestRecord(x, y, name, items) {
  const nameBytes = Buffer.from(name, "utf8");
  const header = Buffer.alloc(9 + nameBytes.length);
  header.writeInt32LE(x);
  header.writeInt32LE(y, 4);
  header[8] = nameBytes.length;
  nameBytes.copy(header, 9);
  return Buffer.concat([header, ...Array.from({ length: 40 }, (_, slot) => {
    const item = items[slot];
    if (!item) return Buffer.alloc(2);
    const bytes = Buffer.alloc(7);
    bytes.writeInt16LE(item.quantity);
    bytes.writeInt32LE(item.id, 2);
    bytes[6] = item.prefix;
    return bytes;
  })]);
}

function makeWorld({ withChests = false } = {}) {
  const frameImportantCount = withChests ? 468 : 0;
  const frameTable = sectionTable + 10 * 4;
  const formatHeader = Buffer.alloc(frameTable + 2 + Math.ceil(frameImportantCount / 8));
  formatHeader.writeInt32LE(194);
  formatHeader.write("relogic", 4);
  formatHeader[11] = 2;
  formatHeader.writeInt16LE(10, 24);
  formatHeader.writeUInt16LE(frameImportantCount, frameTable);
  if (withChests) {
    for (const { tileType } of chestMarkers) {
      formatHeader[frameTable + 2 + Math.floor(tileType / 8)] |= 1 << (tileType % 8);
    }
  }

  const header = Buffer.alloc(341 + name.length + seed.length);
  header[0] = name.length;
  header.write(name, 1);
  header[name.length + 1] = seed.length;
  header.write(seed, name.length + 2);
  const idOffset = name.length + seed.length + 26;
  header.writeInt32LE(37, idOffset);
  header.writeInt32LE(height, idOffset + 20);
  header.writeInt32LE(width, idOffset + 24);
  header.writeInt32LE(spawn.x, idOffset + 106);
  header.writeInt32LE(spawn.y, idOffset + 110);
  header.writeDoubleLE(250, idOffset + 114);
  header.writeDoubleLE(460, idOffset + 122);

  const tiles = [Buffer.from([
    2, 0,            // Active dirt, block ID zero.
    2, 2,            // Grass.
    4, 30,           // A grass wall with no block.
    8, 255,          // Water.
    16, 255,         // Lava.
    24, 255,         // Honey.
    9, 1, 128, 255,  // Shimmer: third flag byte has bit 7 set.
    3, 1, 8, 0, 1,   // Red paint on dirt: third flag byte has bit 3 set.
  ])];
  for (let x = 0; x < width; x++) {
    let usedRows = x === 0 ? 8 : 0;
    const marker = withChests && chestMarkers.find((entry) => x >= entry.x && x < entry.x + entry.width);
    if (marker) {
      const wideId = marker.tileType > 255;
      for (let dy = 0; dy < marker.height; dy++) {
        const tile = Buffer.alloc(wideId ? 7 : 6);
        tile[0] = wideId ? 34 : 2;
        if (wideId) tile.writeUInt16LE(marker.tileType, 1);
        else tile[1] = marker.tileType;
        const frameOffset = wideId ? 3 : 2;
        tile.writeInt16LE((marker.style * marker.width + x - marker.x) * 18, frameOffset);
        tile.writeInt16LE(dy * 18, frameOffset + 2);
        tiles.push(tile);
      }
      usedRows += marker.height;
    }
    const run = Buffer.alloc(3);
    run[0] = 0x80;
    run.writeInt16LE(height - usedRows - 1, 1);
    tiles.push(run);
  }
  const footer = Buffer.alloc(name.length + 6);
  footer[0] = 1;
  footer[1] = name.length;
  footer.write(name, 2);
  footer.writeInt32LE(37, name.length + 2);

  const chests = withChests ? Buffer.concat([
    Buffer.from([4, 0, 40, 0]),
    chestRecord(2, 0, namedChest, {
      0: { id: 1, quantity: 1, prefix: 81 },
      7: { id: 2, quantity: 123, prefix: 0 },
      39: { id: 99999, quantity: 4, prefix: 3 },
    }),
    chestRecord(4, 0, "", { 2: { id: 3, quantity: 12, prefix: 0 } }),
    chestRecord(7, 0, "", {}),
    chestRecord(width, 0, "Out of bounds", {}),
  ]) : Buffer.alloc(4);
  const sections = [
    header,
    Buffer.concat(tiles),
    chests,
    Buffer.alloc(2), // Signs.
    Buffer.alloc(2), // NPCs.
    Buffer.alloc(4), // Tile entities.
    Buffer.alloc(4), // Weighted pressure plates.
    Buffer.alloc(4), // Town manager.
    footer,
  ];
  let offset = formatHeader.length;
  for (const [index, section] of sections.entries()) {
    formatHeader.writeInt32LE(offset, sectionTable + index * 4);
    offset += section.length;
  }
  return Buffer.concat([formatHeader, ...sections]);
}

async function withWorker(signal, useWorker) {
  const bundle = readFileSync(new URL("../editors/world_editor/worker-bundle.js", import.meta.url), "utf8");
  const sandbox = {};
  runInNewContext(bundle, sandbox);
  assert.equal(typeof sandbox.WORLD_WORKER_SOURCE, "string");

  const worker = new Worker(`
    const { parentPort } = require("node:worker_threads");
    globalThis.self = globalThis;
    globalThis.fetch = () => { throw new Error("Network unavailable"); };
    globalThis.postMessage = (result, transfer) => {
      parentPort.postMessage(result, transfer);
      const buffers = [result.pixels, result.patch?.pixels, ...(result.patches ?? []).map((patch) => patch.pixels)];
      if (buffers.some((pixels) => pixels && pixels.byteLength !== 0))
        throw new Error("Pixel buffer must be transferred");
    };
    globalThis.close = () => parentPort.close();
    globalThis.addEventListener = (type, handler) => {
      if (type !== "message") throw new Error("Expected a message listener");
      parentPort.on("message", data => handler({ data }));
    };
    ${sandbox.WORLD_WORKER_SOURCE}
  `, { eval: true });

  const request = (data, transfer) => new Promise((resolve, reject) => {
    if (worker.threadId === -1) {
      reject(new Error("Worker exited before the next request"));
      return;
    }
    const cleanup = () => {
      worker.off("message", receive);
      worker.off("error", fail);
      worker.off("exit", exit);
    };
    const receive = (reply) => { cleanup(); resolve(reply); };
    const fail = (error) => { cleanup(); reject(error); };
    const exit = () => fail(new Error("Worker exited before replying"));
    worker.once("message", receive);
    worker.once("error", fail);
    worker.once("exit", exit);
    worker.postMessage(data, transfer);
  });
  const terminateOnAbort = () => { void worker.terminate(); };
  signal.addEventListener("abort", terminateOnAbort, { once: true });
  try {
    return await useWorker({
      load(input) {
        const bytes = Uint8Array.from(input).buffer;
        const reply = request({ bytes }, [bytes]);
        assert.equal(bytes.byteLength, 0);
        return reply;
      },
      edit(action, operation) {
        return request({ type: "edit", id: 1, action, operation });
      },
      inspect(id, x, y) {
        return request({ type: "inspect", id, x, y });
      },
    });
  } finally {
    signal.removeEventListener("abort", terminateOnAbort);
    await worker.terminate();
  }
}

function renderInWorker(input, signal) {
  return withWorker(signal, (worker) => worker.load(input));
}

test("offline worker sends exact metadata and row-major RGBA tiles", { timeout: 10000 }, async ({ signal }) => {
  const { pixels, chests, materials, ...metadata } = await renderInWorker(makeWorld(), signal);
  assert.deepEqual(metadata, { width, height, spawn, name, seed });
  assert.ok(materials.tile.some(([id, en]) => id === 0 && en === "Dirt Block"));
  assert.deepEqual(materials.tile.map(([id]) => id), catalogIds("tiles"));
  assert.deepEqual(materials.wall.map(([id]) => id), catalogIds("walls"));
  assert.deepEqual(materials.liquid.map(([id]) => id), [1, 2, 3, 4]);
  assert.equal(pixels.byteLength, width * height * 4);
  const rgba = new Uint8Array(pixels);
  const pixel = (x, y) => Array.from(rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 4));
  assert.deepEqual(pixel(0, 0), [124, 88, 62, 255]); // Dirt.
  assert.deepEqual(pixel(0, 1), [23, 178, 77, 255]); // Grass.
  assert.deepEqual(pixel(0, 2), [23, 72, 19, 255]); // Grass wall.
  assert.deepEqual(pixel(0, 3), [9, 61, 191, 255]); // Water.
  assert.deepEqual(pixel(0, 4), [253, 32, 3, 255]); // Lava.
  assert.deepEqual(pixel(0, 5), [254, 194, 20, 255]); // Honey.
  assert.deepEqual(pixel(0, 6), [155, 112, 233, 255]); // Shimmer.
  assert.notDeepEqual(pixel(0, 7), pixel(0, 0)); // Paint.
  assert.notDeepEqual(pixel(1, 0), pixel(1, 200)); // Sky gradient.
  assert.deepEqual(pixel(1, 0), pixel(width - 1, 0));
  assert.notDeepEqual(pixel(width - 1, 250), pixel(width - 1, 460)); // Ground and cavern.
  assert.notDeepEqual(pixel(width - 1, 460), pixel(width - 1, height - 1)); // Cavern and underworld.
  assert.equal(pixel(width - 1, height - 1)[3], 255);
});

test("offline worker reports corrupted bytes and an out-of-bounds spawn", { timeout: 10000 }, async ({ signal }) => {
  const truncated = await renderInWorker(makeWorld().subarray(0, 100), signal);
  assert.match(truncated.error, /world section pointer/i);
  assert.deepEqual(Object.keys(truncated), ["error"]);

  const badSpawn = makeWorld();
  const headerStart = badSpawn.readInt32LE(sectionTable);
  const spawnX = headerStart + 26 + name.length + seed.length + 106;
  badSpawn.writeInt32LE(width, spawnX);
  const rejected = await renderInWorker(badSpawn, signal);
  assert.match(rejected.error, /spawn.*bounds/i);
  assert.deepEqual(Object.keys(rejected), ["error"]);
});

test("worker stays available for tile queries after transferring its image", { timeout: 10000 }, async ({ signal }) => {
  await withWorker(signal, async (worker) => {
    const loaded = await worker.load(makeWorld());
    assert.equal(loaded.pixels.byteLength, width * height * 4);
    assert.deepEqual(await worker.inspect(1, 0, 0), {
      type: "inspect", id: 1, x: 0, y: 0,
      tile: { active: true, type: 0, wall: 0, liquid: 0, liquidType: 0, tileName: ["Dirt Block", "\u571f\u5757"], wallName: null, blockId: 0 },
      chest: null,
    });
    const { tile: wall } = await worker.inspect(2, 0, 2);
    assert.deepEqual(wall, {
      active: false, type: null, wall: 30, liquid: 0, liquidType: 0, tileName: null, wallName: ["Green Candy Cane Wall", "\u7eff\u7cd6\u68d2\u5899"], wallId: 30,
    });
    for (let liquidType = 1; liquidType <= 4; liquidType++) {
      const { tile } = await worker.inspect(2 + liquidType, 0, 2 + liquidType);
      assert.equal(tile.liquid, 255);
      assert.equal(tile.liquidAmount, 255);
      assert.equal(tile.liquidType, liquidType);
    }
    const { tile: painted } = await worker.inspect(7, 0, 7);
    assert.equal(painted.blockColor, 1);
    for (const [x, y] of [[-1, 0], [width, 0], [0, height], [0.5, 0]]) {
      const { type, id, error } = await worker.inspect(8, x, y);
      assert.equal(type, "inspect");
      assert.equal(id, 8);
      assert.match(error, /invalid tile coordinates/i);
    }
    const edge = await worker.inspect(9, width - 1, height - 1);
    assert.equal(edge.tile.active, false);
    assert.equal(edge.chest, null);
  });
});

test("worker maps chest and dresser footprints to localized inventory with slot numbers", { timeout: 10000 }, async ({ signal }) => {
  await withWorker(signal, async (worker) => {
    const loaded = await worker.load(makeWorld({ withChests: true }));
    assert.deepEqual(loaded.chests, chestMarkers);
    const inventories = [
      [
        { slot: 0, id: 1, quantity: 1, prefix: 81, nameEn: "Iron Pickaxe", nameZh: "\u94c1\u9550" },
        { slot: 7, id: 2, quantity: 123, prefix: 0, nameEn: "Dirt Block", nameZh: "\u571f\u5757" },
        { slot: 39, id: 99999, quantity: 4, prefix: 3, nameEn: null, nameZh: null },
      ],
      [{ slot: 2, id: 3, quantity: 12, prefix: 0, nameEn: "Stone Block", nameZh: "\u77f3\u5757" }],
      [],
    ];
    for (const [index, marker] of chestMarkers.entries()) {
      const expected = { ...marker, name: index === 0 ? namedChest : "", items: inventories[index] };
      for (let dx = 0; dx < marker.width; dx++) {
        for (let dy = 0; dy < marker.height; dy++) {
          const { chest, tile } = await worker.inspect(index, marker.x + dx, marker.y + dy);
          assert.deepEqual(chest, expected);
          assert.equal(tile.type, marker.tileType);
        }
      }
    }
    assert.equal((await worker.inspect(4, 6, 2)).chest, null);
  });
});

test("worker reports queries before loading and clears the previous world on reload", { timeout: 10000 }, async ({ signal }) => {
  await withWorker(signal, async (worker) => {
    const before = await worker.inspect(10, 0, 0);
    assert.deepEqual(before, { type: "inspect", id: 10, x: 0, y: 0, error: "Load a world before inspecting tiles" });
    assert.equal((await worker.load(makeWorld({ withChests: true }))).chests.length, 3);
    assert.ok((await worker.inspect(11, 2, 0)).chest);
    const invalid = await worker.load(Buffer.alloc(0));
    assert.ok(invalid.error);
    assert.equal((await worker.inspect(12, 2, 0)).error, before.error);
    const loaded = await worker.load(makeWorld());
    assert.deepEqual(loaded.chests, []);
    assert.equal((await worker.inspect(13, 2, 0)).chest, null);
  });
});


test("offline worker transfers edit patches and keeps inspection and draft synchronized", { timeout: 10000 }, async ({ signal }) => {
  await withWorker(signal, async (worker) => {
    const { pixels } = await worker.load(makeWorld());
    const operation = { x: 2, y: 3, width: 2, height: 2, layer: "tile", id: 0 };
    const { patch, dirty } = await worker.edit("paint", operation);
    const { pixels: patchPixels, ...rect } = patch;
    assert.deepEqual(rect, { x: 2, y: 3, width: 2, height: 2 });
    assert.equal(patchPixels.byteLength, 16);
    assert.deepEqual(new Uint8Array(patchPixels).slice(0, 4), new Uint8Array([124, 88, 62, 255]));
    assert.equal(dirty, true);
    assert.equal((await worker.inspect(2, 3, 4)).tile.type, 0);
    assert.deepEqual((await worker.edit("draft")).operations, [operation]);
    const undone = await worker.edit("undo");
    assert.equal(undone.dirty, false);
    const offset = (3 * width + 2) * 4;
    assert.deepEqual(new Uint8Array(undone.patch.pixels).slice(0, 4), new Uint8Array(pixels).slice(offset, offset + 4));
    assert.equal((await worker.edit("redo")).dirty, true);
  });
});

test("offline worker edits every layer at world corners and returns raw tile types to the eyedropper", { timeout: 10000 }, async ({ signal }) => {
  await withWorker(signal, async (worker) => {
    await worker.load(makeWorld());
    for (const [x, y, id] of [[0, 0, 53], [width - 1, 0, 4], [0, height - 1, 21], [width - 1, height - 1, 3]]) {
      const corner = { x, y, width: 1, height: 1 };
      for (const material of [{ layer: "tile", id }, { layer: "wall", id: 1 }, { layer: "liquid", id: 4, amount: 97 }]) {
        assert.equal((await worker.edit("paint", { ...corner, ...material })).error, undefined);
      }
      const { tile } = await worker.inspect(1, x, y);
      assert.deepEqual([tile.type, tile.wall, tile.liquidType, tile.liquid], [id, 1, 4, 97]);
      assert.equal((await worker.edit("paint", { ...corner, layer: "tile", id: null })).error, undefined);
      const { tile: erased } = await worker.inspect(2, x, y);
      assert.deepEqual([erased.type, erased.wall, erased.liquidType, erased.liquid], [null, 1, 4, 97]);
    }
  });
});

test("format 329 uses vanilla names, chest slots and display items", { timeout: 10000 }, async ({ signal }) => {
  const { fixtureWorld } = await import("./fixtures/world.mjs");
  const { readWld, writeWld } = await import("../vendor/terraria-world-file/codec.mjs");
  const wld = await readWld(fixtureWorld({ skyblock: true, chestSlots: 40 }));
  const tiles = wld.worldTiles.tiles;
  for (const [id, x, y] of [[21, 10, 20], [698, 5, 6], [723, 7, 7], [724, 8, 8], [471, 14, 14]])
    tiles.setTile(x, y, { blockId: id });
  const item = { id: 4, stack: 1, prefix: 0 };
  wld.tileEntities.entities.push(
    { id: 12, type: 8, position: {x: 5, y: 6}, item },
    { id: 13, type: 9, position: {x: 7, y: 7}, itemId: 4612 },
    { id: 14, type: 10, position: {x: 8, y: 8}, itemId: 2019 },
    { id: 15, type: 4, position: {x: 14, y: 14}, item },
  );
  await withWorker(signal, async worker => {
    const {materials, error} = await worker.load(writeWld(wld));
    assert.equal(error, undefined);
    assert.ok(materials.tile.some(([id, en]) => id === 753 && en === "Giant Tiki"));
    assert.ok(materials.wall.some(([id, en]) => id === 366 && en === "Boulder Wall"));
    assert.equal((await worker.inspect(1, 10, 20)).chest.items[0].id, 2350);
    for (const [x, y, expected] of [[5, 7, 4], [7, 7, 4612], [8, 8, 2019], [16, 16, 4]]) {
      const {tile} = await worker.inspect(2, x, y);
      assert.equal(tile.entity.item.id, expected);
    }
  });
});
