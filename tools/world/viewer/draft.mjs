import { TileFlag as flag } from "./tile-flags.mjs";

const pageSize = 1024;
const blockMask = flag.IS_BLOCK_ACTIVE | flag.SLOPE_MASK | flag.ACTUATOR | flag.ACTUATED |
  flag.INVISIBLE_BLOCK | flag.FULL_BRIGHT_BLOCK;
const wallMask = flag.INVISIBLE_WALL | flag.FULL_BRIGHT_WALL;

// Input arrives in column-major order. Retain runs for the previous column
// so a dense fill produces a single rectangle without storing every cell.
function rectangleBuilder(height) {
  const result = [];
  let previous = new Map();
  let current = new Map();
  let column = -1;
  let start = -1;
  let end = -1;

  function flush() {
    if (start === -1) return;
    const x = Math.floor(start / height);
    const y = start % height;
    const count = end - start + 1;
    if (x !== column) {
      if (x !== column + 1) current.clear();
      [previous, current] = [current, previous];
      current.clear();
      column = x;
    }
    const key = y * height + count;
    const rect = previous.get(key);
    if (rect) rect.width++;
    else result.push({ x, y, width: 1, height: count });
    current.set(key, rect ?? result.at(-1));
  }

  return {
    add(index) {
      if (start === -1 || index !== end + 1 || index % height === 0) {
        flush();
        start = index;
      }
      end = index;
    },
    finish() {
      flush();
      return result;
    },
  };
}

function material(layer, arrays, i) {
  if (layer === "tile") return arrays[4][i] & flag.IS_BLOCK_ACTIVE ? arrays[0][i] : -1;
  if (layer === "wall") return arrays[0][i];
  return arrays[0][i] | (arrays[1][i] << 8);
}

function writeFlags(flags, i, mask, value) {
  flags[i] = (flags[i] & ~mask) | (value & mask);
}

function paintCell(layer, arrays, i, original, offset, target) {
  if (layer === "tile") {
    const same = target === material(layer, original, offset);
    arrays[0][i] = target < 0 ? 0 : target;
    arrays[1][i] = same ? original[1][offset] : 0;
    arrays[2][i] = same ? original[2][offset] : 0;
    arrays[3][i] = target < 0 ? 0 : original[3][offset];
    writeFlags(arrays[4], i, blockMask, target < 0 ? 0 : original[4][offset] | flag.IS_BLOCK_ACTIVE);
  } else if (layer === "wall") {
    arrays[0][i] = target;
    arrays[1][i] = target ? original[1][offset] : 0;
    writeFlags(arrays[2], i, wallMask, target ? original[2][offset] : 0);
  } else {
    arrays[0][i] = target & 255;
    arrays[1][i] = target >> 8;
  }
}

function restoreCell(layer, arrays, i, snapshot, offset) {
  const mask = layer === "tile" ? blockMask : layer === "wall" ? wallMask : 0;
  const fields = arrays.length - (mask ? 1 : 0);
  for (let field = 0; field < fields; field++) arrays[field][i] = snapshot[field][offset];
  if (mask) writeFlags(arrays[fields], i, mask, snapshot[fields][offset]);
}

function capture(arrays, start) {
  return arrays.map((array) => array.slice(start, start + pageSize));
}

function sortedPages(snapshots) {
  return Array.from(snapshots.keys()).sort((a, b) => a - b);
}

function targetMaterial(tiles, rules, operation) {
  const { x, y, width, height, layer, id, amount } = operation ?? {};
  if (![x, y, width, height].every(Number.isSafeInteger) || x < 0 || y < 0 ||
      width <= 0 || height <= 0 || width > tiles.width - x || height > tiles.height - y) {
    throw new RangeError("Edit rectangle outside world bounds");
  }
  const valid = layer === "tile" || layer === "wall" || layer === "liquid";
  const known = Number.isInteger(id) && (layer === "tile" ? rules.tiles.has(id) :
    layer === "wall" ? id > 0 && rules.walls.has(id) : id >= 1 && id <= 4);
  if (!valid || (id !== null && !known)) throw new RangeError("Invalid edit layer or material ID");
  if (amount !== undefined && !(layer === "liquid" && id !== null && Number.isInteger(amount) && amount >= 1 && amount <= 255)) {
    throw new RangeError("Invalid liquid amount");
  }
  if (layer === "tile") return id ?? -1;
  if (layer === "wall") return id ?? 0;
  return id === null ? 0 : (id << 8) | (amount ?? 255);
}

export function createDraft(tiles, rules) {
  const layers = {
    tile: [tiles.blockId, tiles.frameX, tiles.frameY, tiles.blockColor, tiles.flags],
    wall: [tiles.wallId, tiles.wallColor, tiles.flags],
    liquid: [tiles.liquidAmount, tiles.liquidType],
  };
  const counts = { tiles: 0, walls: 0, liquids: 0 };
  const undo = [];
  const redo = [];
  const original = new Map();
  let stroke = null;

  function track(layer, base, before, after) {
    counts[layer + "s"] += (after !== base) - (before !== base);
  }

  // Each layer is copied once per touched page. The initial snapshot can
  // belong to both the baseline and the first stroke that touches the page.
  function snapshot(group, layer, start) {
    if (!group.has(start)) group.set(start, {});
    if (!original.has(start)) original.set(start, {});
    const page = group.get(start);
    const base = original.get(start);
    if (!page[layer]) {
      page[layer] = capture(layers[layer], start);
      base[layer] ??= page[layer];
    }
    return base[layer];
  }

  function paint(operation) {
    const target = targetMaterial(tiles, rules, operation);
    const { x, y, width, height, layer } = operation;
    const arrays = layers[layer];
    const group = stroke ?? new Map();
    const rects = rectangleBuilder(tiles.height);
    let pageStart = -1;
    let base;
    let changed = false;
    for (let column = x; column < x + width; column++) {
      const first = tiles.index(column, y);
      for (let i = first; i < first + height; i++) {
        const before = material(layer, arrays, i);
        if (before === target) continue;
        const offset = i % pageSize;
        if (i - offset !== pageStart) {
          pageStart = i - offset;
          base = snapshot(group, layer, pageStart);
        }
        track(layer, material(layer, base, offset), before, target);
        paintCell(layer, arrays, i, base, offset, target);
        rects.add(i);
        changed = true;
      }
    }
    if (changed) {
      redo.length = 0;
      if (!stroke) undo.push(group);
    }
    return rects.finish();
  }

  function restore(group, swap = false) {
    const rects = rectangleBuilder(tiles.height);
    for (const start of sortedPages(group)) {
      const snapshots = Object.entries(group.get(start));
      const base = original.get(start);
      const count = snapshots[0][1][0].length;
      if (swap) group.set(start, Object.fromEntries(snapshots.map(([layer]) => [layer, capture(layers[layer], start)])));
      for (let offset = 0; offset < count; offset++) {
        const i = start + offset;
        let changed = false;
        for (const [layer, saved] of snapshots) {
          const arrays = layers[layer];
          const before = material(layer, arrays, i);
          const after = material(layer, saved, offset);
          if (before === after) continue;
          track(layer, material(layer, base[layer], offset), before, after);
          restoreCell(layer, arrays, i, saved, offset);
          changed = true;
        }
        if (changed) rects.add(i);
      }
    }
    return rects.finish();
  }

  function draftOperations() {
    const operations = [];
    const pages = sortedPages(original);
    for (const [layer, arrays] of Object.entries(layers)) {
      if (!counts[layer + "s"]) continue;
      const materials = new Map();
      for (const start of pages) {
        const base = original.get(start)[layer];
        if (!base) continue;
        for (let offset = 0; offset < base[0].length; offset++) {
          const i = start + offset;
          const after = material(layer, arrays, i);
          if (after === material(layer, base, offset)) continue;
          if (!materials.has(after)) materials.set(after, rectangleBuilder(tiles.height));
          materials.get(after).add(i);
        }
      }
      for (const [key, builder] of materials) {
        const id = layer === "tile" ? (key < 0 ? null : key) : layer === "wall" ? key || null : key >> 8 || null;
        const liquid = layer === "liquid" && id !== null ? { amount: key & 255 } : {};
        for (const rect of builder.finish()) operations.push({ layer, id, ...rect, ...liquid });
      }
    }
    return operations;
  }

  function end() {
    if (stroke?.size) undo.push(stroke);
    stroke = null;
  }

  return function edit(action, operation) {
    let rects = [];
    let operations;
    switch (action) {
      case "begin":
        end();
        stroke = new Map();
        break;
      case "paint":
        rects = paint(operation);
        break;
      case "end":
        end();
        break;
      case "undo":
      case "redo": {
        end();
        const source = action === "undo" ? undo : redo;
        const target = action === "undo" ? redo : undo;
        const group = source.pop();
        if (group) {
          rects = restore(group, true);
          target.push(group);
        }
        break;
      }
      case "draft":
        operations = draftOperations();
        break;
      case "stats":
        return { counts: { ...counts } };
      case "reset":
        rects = restore(original);
        original.clear();
        undo.length = redo.length = 0;
        stroke = null;
        break;
      default:
        throw new Error("Unknown world edit action");
    }
    return {
      rects,
      operations,
      canUndo: undo.length > 0 || Boolean(stroke?.size),
      canRedo: redo.length > 0,
      dirty: counts.tiles > 0 || counts.walls > 0 || counts.liquids > 0,
    };
  };
}
