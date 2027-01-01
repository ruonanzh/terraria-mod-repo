import assert from "node:assert/strict";
import test from "node:test";
import { findTree } from "../tools/world/examples/find-tree.mjs";
import { findCave } from "../tools/world/examples/find-cave.mjs";
import { findBiome } from "../tools/world/examples/find-biome.mjs";
import { inspectArea } from "../tools/world/examples/inspect-area.mjs";

function fixture(entries) {
  const cells = new Map(entries.map(([x, y, tile]) => [`${x},${y}`, tile]));
  return {
    width: 16,
    height: 14,
    spawn: { x: 8, y: 3 },
    surface: 5.5,
    rockLayer: 11.5,
    tileIds: { Dirt: 0, Trees: 5, PalmTree: 323, SnowBlock: 147, IceBlock: 161 },
    getTile(x, y) {
      assert.ok(Number.isInteger(x) && x >= 0 && x < this.width);
      assert.ok(Number.isInteger(y) && y >= 0 && y < this.height);
      return cells.get(`${x},${y}`) ?? {};
    },
  };
}

test("findTree ranks vertical runs and checks the last column and row", () => {
  const w = fixture([
    [7, 3, { blockId: 5 }], [7, 4, { blockId: 5 }], [7, 5, { blockId: 5 }],
    [15, 3, { blockId: 323 }], [15, 4, { blockId: 323 }], [15, 5, { blockId: 323 }],
    [4, 3, { blockId: 5 }], [4, 4, { blockId: 323 }], [4, 5, { blockId: 5 }],
  ]);
  const output = findTree(w, { minHeight: 3, limit: 2 });
  assert.deepEqual(output.results.map(({ x, top, bottom, tile }) => [x, top, bottom, tile]), [
    [7, 3, 5, "Trees"], [15, 3, 5, "PalmTree"],
  ]);
  assert.deepEqual(findTree(w, { minHeight: 3, limit: 1 }).results, output.results.slice(0, 1));
  assert.equal(output.matches, 2);
});

test("findCave finds unaligned dry rectangles with or without walls", () => {
  const entries = Array.from({ length: 16 }, (_, x) =>
    Array.from({ length: 3 }, (_, row) => [x, 6 + row, { blockId: 0 }])).flat();
  entries.push(
    [1, 7, {}], [2, 7, {}], [1, 8, { wallId: 2 }], [2, 8, { wallId: 2 }],
    [3, 7, { liquidAmount: 1 }], [3, 8, {}],
  );
  const output = findCave(fixture(entries), { width: 2, height: 2, minY: 6, maxY: 8 });
  assert.equal(output.matches, 1);
  assert.deepEqual(output.results.map(({ x, y }) => [x, y]), [[1, 7]]);
});

test("findCave counts overlapping rectangles and ranks only the requested number", () => {
  const w = fixture([]);
  const output = findCave(w, { width: 2, height: 2, minY: 6, maxY: 8, limit: 1 });
  assert.equal(output.matches, 30);
  assert.deepEqual(output.results.map(({ x, y }) => [x, y]), [[7, 6]]);
});

test("findBiome scores named tile evidence and checks the final short band", () => {
  const output = findBiome(fixture([
    [0, 6, { blockId: 147 }], [2, 6, { blockId: 161 }],
    [14, 6, { blockId: 147 }],
  ]), { minY: 6, maxY: 6, bandWidth: 7, step: 2 });
  assert.equal(output.matches, 2);
  assert.deepEqual(output.results.map(({ minX, maxX }) => [minX, maxX]), [[14, 15], [0, 6]]);
  assert.deepEqual(output.results[1].counts, { SnowBlock: 1, IceBlock: 1 });
  assert.equal(output.results[1].samples, 4);
});

test("inspectArea distinguishes Dirt, empty cells, walls and liquid types", () => {
  const world = fixture([
    [14, 12, { blockId: 0, wallId: 2 }], [15, 12, { wallId: 2, liquidType: 1, liquidAmount: 255 }],
    [15, 13, { liquidType: 2, liquidAmount: 64 }],
  ]);
  const output = inspectArea(world, { x: 14, y: 12, width: 2, height: 2 });
  assert.deepEqual(output.bounds, { minX: 14, maxX: 15, minY: 12, maxY: 13 });
  assert.equal(output.emptyTiles, 3);
  assert.deepEqual(output.blocks, [{ id: 0, name: "Dirt", count: 1 }]);
  assert.deepEqual(output.walls, [{ id: 2, name: "DirtUnsafe", housing: false, count: 2 }]);
  assert.deepEqual(output.liquids, [
    { type: 1, name: "Water", cells: 1, amount: 255 },
    { type: 2, name: "Lava", cells: 1, amount: 64 },
  ]);
  assert.throws(() => inspectArea(world, { x: 15, y: 13, width: 2, height: 2 }), RangeError);
});

test("inspectArea reports housing from walls.tsv and keeps unknown walls in the ranking", () => {
  const world = fixture([
    [0, 0, { wallId: 215 }], [1, 0, { wallId: 1 }], [2, 0, { wallId: 215 }],
    [3, 0, { wallId: 65535 }], [4, 0, { wallId: 0 }],
  ]);
  const bounds = { x: 0, y: 0, width: 5, height: 1 };
  const result = inspectArea(world, bounds);
  assert.equal(result.distinctWallIds, 3);
  assert.deepEqual(result.walls, [
    { id: 215, name: "RocksUnsafe4", housing: false, count: 2 },
    { id: 1, name: "Stone", housing: true, count: 1 },
    { id: 65535, name: null, housing: null, count: 1 },
  ]);
  assert.deepEqual(inspectArea(world, { ...bounds, limit: 1 }).walls, result.walls.slice(0, 1));
  assert.deepEqual(inspectArea(world, { ...bounds, x: 4, width: 1 }).walls, []);
});

test("empty candidate queries stay empty and unknown names fail before scanning", () => {
  const w = fixture([]);
  assert.deepEqual(findTree(w).results, []);
  assert.deepEqual(findCave(w, { width: w.width + 1 }).results, []);
  assert.deepEqual(findBiome(w).results, []);
  assert.throws(() => findTree(w, { tileNames: ["Custom"] }), /Unknown vanilla tile: Custom/);
  assert.throws(() => findBiome(w, { step: 0 }), RangeError);
});
