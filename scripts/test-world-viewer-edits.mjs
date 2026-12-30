import assert from "node:assert/strict";
import test from "node:test";
import { createDraft } from "../tools/world/viewer/draft.mjs";
import { TileFlag as flag } from "../tools/world/viewer/tile-flags.mjs";

function setup(width = 12, height = 12) {
  const tiles = { width, height, index: (x, y) => x * height + y };
  for (const field of ["blockId", "wallId", "flags"]) {
    tiles[field] = new Uint16Array(width * height);
  }
  for (const field of ["frameX", "frameY"]) {
    tiles[field] = new Int16Array(width * height);
  }
  for (const field of ["blockColor", "wallColor", "liquidAmount", "liquidType"]) {
    tiles[field] = new Uint8Array(width * height);
  }
  const rules = { tiles: new Set([0, 1, 21, 53]), walls: new Set([1, 2]) };
  return { tiles, edit: createDraft(tiles, rules) };
}

const rect = (x, y, width = 1, height = 1) => ({ x, y, width, height });

test("paints incrementally and restores a whole stroke on undo and redo", () => {
  const { tiles, edit } = setup();
  const operation = { ...rect(2, 3), layer: "tile", id: 0 };
  edit("begin");
  assert.deepEqual(edit("paint", operation).rects, [rect(2, 3)]);
  assert.deepEqual(edit("paint", { ...operation, x: 3 }).rects, [rect(3, 3)]);
  edit("end");
  assert.equal(tiles.flags[tiles.index(2, 3)], flag.IS_BLOCK_ACTIVE);
  assert.deepEqual(edit("draft").operations, [{ ...operation, width: 2 }]);
  assert.deepEqual(edit("undo").rects, [rect(2, 3, 2)]);
  assert.equal(tiles.flags[tiles.index(2, 3)], 0);
  assert.equal(edit("redo").dirty, true);
  assert.equal(edit("reset").dirty, false);
  assert.deepEqual(edit("draft").operations, []);
});

test("paints frame-important and falling tiles at the edges and next to other objects", () => {
  const { tiles, edit } = setup();
  const tile = (x, y, id) => ({ ...rect(x, y), layer: "tile", id });
  const neighbor = tiles.index(2, 2);
  tiles.flags[neighbor] = flag.IS_BLOCK_ACTIVE;
  tiles.blockId[neighbor] = 53;
  for (const operation of [tile(2, 3, 1), tile(0, 0, 21), tile(11, 11, 53)]) {
    assert.deepEqual(edit("paint", operation).rects, [rect(operation.x, operation.y)]);
    assert.equal(tiles.blockId[tiles.index(operation.x, operation.y)], operation.id);
  }
  assert.equal(tiles.blockId[neighbor], 53);
  assert.deepEqual(edit("stats").counts, { tiles: 3, walls: 0, liquids: 0 });
});

test("fills and erases independent layers in cells with foreground and liquid", () => {
  const { tiles, edit } = setup();
  const area = rect(2, 3, 2, 2);
  const tile = { ...area, layer: "tile", id: 1 };
  const wall = { ...area, layer: "wall", id: 1 };
  const liquid = { ...area, layer: "liquid", id: 2, amount: 128 };
  const i = tiles.index(2, 3);
  tiles.flags[i] = flag.WIRE_BLUE | flag.WIRE_RED;
  edit("begin");
  edit("paint", tile);
  edit("paint", wall);
  edit("paint", liquid);
  edit("end");
  assert.equal(tiles.blockId[i], 1);
  assert.equal(tiles.wallId[i], 1);
  assert.equal(tiles.liquidAmount[i], 128);
  assert.equal(tiles.liquidType[i], 2);
  assert.deepEqual(edit("draft").operations, [tile, wall, liquid]);
  assert.deepEqual(edit("stats").counts, { tiles: 4, walls: 4, liquids: 4 });
  assert.deepEqual(edit("undo").rects, [area]);
  assert.equal(tiles.flags[i], flag.WIRE_BLUE | flag.WIRE_RED);
  assert.deepEqual(edit("redo").rects, [area]);
  edit("paint", { ...liquid, id: null, amount: undefined });
  assert.equal(tiles.liquidAmount[i], 0);
  assert.equal(tiles.liquidType[i], 0);
  assert.equal(tiles.blockId[i], 1);
  assert.equal(tiles.wallId[i], 1);
  assert.equal(tiles.flags[i], flag.WIRE_BLUE | flag.WIRE_RED | flag.IS_BLOCK_ACTIVE);
});

test("erases only foreground properties and restores original frame, paint and flags", () => {
  const { tiles, edit } = setup();
  const i = tiles.index(2, 3);
  const otherLayers = flag.WIRE_RED | flag.INVISIBLE_WALL;
  const blockFlags = flag.IS_BLOCK_ACTIVE | flag.ACTUATOR | flag.ACTUATED | flag.INVISIBLE_BLOCK | (2 << 11);
  tiles.flags[i] = otherLayers | blockFlags;
  tiles.blockId[i] = 21;
  tiles.frameX[i] = 36;
  tiles.frameY[i] = -18;
  tiles.blockColor[i] = 4;
  tiles.wallId[i] = 2;
  tiles.wallColor[i] = 5;
  tiles.liquidAmount[i] = 50;
  tiles.liquidType[i] = 1;

  const operation = { ...rect(2, 3), layer: "tile", id: null };
  edit("paint", { ...operation, id: 1 });
  assert.equal(tiles.frameX[i], 0);
  assert.equal(tiles.frameY[i], 0);
  assert.equal(tiles.blockColor[i], 4);
  assert.equal(tiles.flags[i], otherLayers | blockFlags);
  edit("paint", operation);
  assert.equal(tiles.flags[i], otherLayers);
  assert.equal(tiles.blockColor[i], 0);
  assert.equal(tiles.wallId[i], 2);
  assert.equal(tiles.wallColor[i], 5);
  assert.equal(tiles.liquidAmount[i], 50);
  assert.equal(tiles.liquidType[i], 1);

  assert.equal(edit("paint", { ...operation, id: 21 }).dirty, false);
  assert.equal(tiles.flags[i], otherLayers | blockFlags);
  assert.equal(tiles.frameX[i], 36);
  assert.equal(tiles.frameY[i], -18);
  assert.equal(tiles.blockColor[i], 4);
  assert.deepEqual(edit("draft").operations, []);
});

test("clears wall paint and coating on erase and restores them on undo", () => {
  const { tiles, edit } = setup();
  const i = tiles.index(2, 3);
  const blockFlags = flag.IS_BLOCK_ACTIVE | flag.FULL_BRIGHT_BLOCK | flag.WIRE_YELLOW;
  const wallFlags = flag.INVISIBLE_WALL | flag.FULL_BRIGHT_WALL;
  tiles.flags[i] = blockFlags | wallFlags;
  tiles.wallId[i] = 2;
  tiles.wallColor[i] = 5;
  edit("paint", { ...rect(2, 3), layer: "wall", id: null });
  assert.equal(tiles.flags[i], blockFlags);
  assert.equal(tiles.wallId[i], 0);
  assert.equal(tiles.wallColor[i], 0);
  edit("undo");
  assert.equal(tiles.flags[i], blockFlags | wallFlags);
  assert.equal(tiles.wallColor[i], 5);
});

test("rejects out-of-bounds rectangles and malformed operations before painting", () => {
  const { tiles, edit } = setup();
  const operation = { ...rect(11, 11), layer: "wall", id: 1 };
  for (const args of [{ x: -1 }, { width: 2 }, { height: 0 }, { y: 1.5 }]) {
    assert.throws(() => edit("paint", { ...operation, ...args }), /world bounds/);
  }
  for (const args of [{ layer: "unknown" }, { id: 65536 }, { id: 0 }, { layer: "liquid", id: 5 }]) {
    assert.throws(() => edit("paint", { ...operation, ...args }), /material ID/);
  }
  assert.throws(() => edit("paint", { ...operation, layer: "liquid", amount: 256 }), /liquid amount/);
  assert.equal(tiles.wallId.some(Boolean), false);
  assert.deepEqual(edit("draft").operations, []);
});

test("saves fragmented drafts and undoes the whole stroke", () => {
  const { tiles, edit } = setup(520, 4);
  edit("begin");
  for (let x = 1; x <= 513; x += 2) edit("paint", { ...rect(x, 1), layer: "wall", id: 1 });
  edit("end");
  assert.equal(edit("draft").operations.length, 257);
  const rolledBack = edit("undo");
  assert.equal(rolledBack.rects.length, 257);
  assert.equal(rolledBack.dirty, false);
  assert.equal(rolledBack.canUndo, false);
  assert.equal(tiles.wallId.some(Boolean), false);
});

test("fills the whole world above the previous area cap and resets all affected cells", () => {
  const width = 1200;
  const height = 900;
  const { tiles, edit } = setup(width, height);
  const operation = { ...rect(0, 0, width, height), layer: "wall", id: 2 };
  assert.deepEqual(edit("paint", operation).rects, [rect(0, 0, width, height)]);
  assert.deepEqual(edit("draft").operations, [operation]);
  assert.equal(edit("stats").counts.walls, width * height);
  assert.ok(tiles.wallId.every((id) => id === 2));
  assert.equal(edit("reset").dirty, false);
  assert.equal(edit("stats").counts.walls, 0);
  assert.ok(tiles.wallId.every((id) => id === 0));
});
