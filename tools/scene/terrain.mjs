import { readFileSync } from "node:fs";
import { encodePng } from "../../.pi/lib/art-png.ts";
import data from "../../docs/game-data/terrain-frames.json" with { type: "json" };
import { frameChoices, variantAt } from "../world/texture/frames.mjs";
import { Surface } from "../world/texture/render.mjs";
import { loadSheets } from "../world/texture/sheets.mjs";

// Coordinates are fixed so both sides show the same variants. They match
// the reference crops used to compare the offline renderer with the game.
const shapes = {
  block: {
    x: 2083,
    y: 200,
    rows: [
      "##..#####..##",
      "##..#####..##",
      "#############",
      "#############",
      "#####...#####",
      "####.....####",
      "###.......###",
    ],
  },
  grass: {
    x: 2104,
    y: 200,
    rows: [
      "....#####....",
      "..##ddddd##..",
      ".#ddddddddd#.",
      "#ddddddddddd#",
      "#ddddddddddd#",
      "#ddddddddddd#",
      "#############",
    ],
  },
  wall: {
    x: 2104,
    y: 187,
    rows: [
      "...##...##...",
      "..#########..",
      ".###########.",
      "#############",
      "#####...#####",
      "#####...#####",
      "#####...#####",
    ],
  },
};

function table(name) {
  const path = new URL(`../../docs/game-data/${name}.tsv`, import.meta.url);
  const [head, ...rows] = readFileSync(path, "utf8").trimEnd().split(/\r?\n/);
  return { columns: head.split("\t"), rows: rows.map((row) => row.split("\t")) };
}

function tileName(id) {
  const [, key, en, zh] = table("tiles").rows.find((row) => +row[0] === id);
  return { itemName: en || key, itemNameZh: zh };
}

function terrain(type, id) {
  const wall = type === "wall";
  if (!Object.hasOwn(shapes, type)) return;
  if (data[wall ? "walls" : "tiles"][id] === undefined) return;
  if (type === "grass" && data.soils[id] === undefined) return;
  const { x, y } = shapes[type];
  // Use separate upright strands for ropes, columns and vines.
  const labels = table(wall ? "walls" : "tiles").rows;
  const [, key, itemName, itemNameZh] = labels.find((row) => +row[0] === id);
  const upright = /Rope|Chain|Vines?|Beam|Column|Thorns|SillyStreamer/.test(key);
  const rows = type === "block" && upright ? Array(6).fill("#..#..#") : shapes[type].rows;
  const cells = [];
  rows.forEach((row, dy) =>
    [...row].forEach((c, dx) => {
      if (c === ".") return;
      const value = wall ? { wallId: id } : { blockId: c === "#" ? id : data.soils[id] };
      cells.push({ ...value, x: x + dx, y: y + dy });
    }),
  );
  const meta = { itemName, itemNameZh };
  if (type === "grass") meta.soilName = labels.find((row) => +row[0] === data.soils[id])[2];
  return { cells, width: rows[0].length, height: rows.length, x, y, boxes: [], meta };
}

function itemsForTile(id) {
  const { columns, rows } = table("items");
  const tile = columns.indexOf("createTile"),
    style = columns.indexOf("placeStyle");
  return rows
    .filter((fields) => +fields[tile] === id)
    .map((fields) => ({
      itemId: +fields[0],
      itemName: fields[2],
      itemNameZh: fields[3],
      style: +fields[style],
    }));
}

function inside(img, [x, y, w, h]) {
  return x >= 0 && y >= 0 && x + w <= img.width && y + h <= img.height;
}

function changed(original, replacement, [x, y, w, h]) {
  for (let v = 0; v < h; v++)
    for (let u = 0; u < w; u++) {
      const p = ((y + v) * original.width + x + u) * 4;
      if (
        (original.rgba[p + 3] || replacement.rgba[p + 3]) &&
        original.rgba.readUInt32LE(p) !== replacement.rgba.readUInt32LE(p)
      )
        return true;
    }
  return false;
}

// Representative sprite regions for objects drawn outside the normal cell grid.
// The coordinates are PNG pixels, not world frames (TileDrawing and Minecart).
function staticRects(id, original) {
  switch (id) {
    case 137:
      return Array.from({ length: 6 }, (_, i) => [0, i * 18, 16, 18]);
    case 380:
      // WorldGen.TileFrame selects column three when neither side joins.
      return Array.from({ length: 8 }, (_, i) => [54, i * 18, 16, 16]);
    case 314:
      return [
        [18, 0, 16, 16],
        [18, 72, 16, 16],
        [36, 54, 16, 16],
      ];
    case 726:
    case 752:
      return [[0, 0, original.width, original.height]];
    case 751:
      return Array.from({ length: 7 }, (_, i) => [0, i * 46, 56, 46]);
    case 637:
      return [[0, 0, 16, 20]];
    case 529:
      return [[0, 0, 16, 32]];
    case 80:
      return [[0, 0, 16, 34]];
    case 72:
    case 129:
    case 518:
    case 519:
    case 549:
    case 571:
      return [[0, 0, 16, 16]];
    case 5:
    case 323:
    case 596:
    case 616:
    case 634:
      return [[0, 0, 20, 20]];
    default:
      if (id >= 583 && id <= 589) return [[0, 0, 20, 20]];
  }
}

// Count placement styles, not items or alternate anchors for the same style.
function styleStrip(id, items, styles, affected) {
  const shown = [...affected].sort((a, b) => a - b).slice(0, 4);
  return {
    ...tileName(id),
    styles: { total: new Set(styles).size, shown },
    styleNames: shown.map((style) => {
      const matches = items.filter((i) => i.style === style);
      return matches.length === 1 ? matches[0] : undefined;
    }),
  };
}

function staticSample(id, rects, original, replacement, itemId) {
  const items = itemsForTile(id);
  const item = items.find((i) => i.itemId === itemId);
  if (itemId !== undefined && !item) return;
  const candidates = rects.map((_, i) => i).filter((i) => inside(original, rects[i]));
  const modified = candidates.filter((i) => changed(original, replacement, rects[i]));
  // Some single objects use several animation frames, not separate styles.
  const strip =
    !item && items.length > 1 && modified.length > 1
      ? styleStrip(id, items, candidates, modified)
      : undefined;
  const indices = strip?.styles.shown ?? [item?.style ?? modified[0] ?? candidates[0]];
  if (!indices.every((i) => candidates.includes(i))) return;
  const boxes = indices.map((i) => rects[i]);
  const [, , w, h] = boxes[0];
  const [before, after] = [original, replacement].map((sheet) => {
    const target = new Surface((w + 8) * boxes.length + 8, h + 16);
    boxes.forEach(([sx, sy], i) => target.drawImage(sheet, sx, sy, w, h, 8 + i * (w + 8), 8, w, h));
    return encodePng(target);
  });
  return { ...(strip ?? item ?? tileName(id)), staticSample: true, frames: [{ before, after, boxes }] };
}

// World frames can wrap into a different row/column in the actual sheet.
// The companion table uses the same placement and cell order as tile-objects.
function placements(id, original, replacement) {
  const objects = JSON.parse(
    readFileSync(new URL("../../docs/game-data/tile-objects.json", import.meta.url), "utf8"),
  );
  const object = Object.values(objects).find((o) => o.id === id);
  const { offsets, index } = data.furniture[id];
  const choices = Buffer.from(index, "base64");
  let i = 0;
  const result = [];
  for (const style of object.styles) {
    const rects = style.frames.flat().map(([x, y]) => {
      const offset = offsets[choices[i++]];
      if (!offset) return;
      const [dx, dy, w, h, top] = offset;
      return [x + dx, y + dy, w, h, top];
    });
    if (rects.some((rect) => !rect || !inside(original, rect))) continue;
    result.push({ ...style, rects, changed: rects.some((r) => changed(original, replacement, r)) });
  }
  return result;
}

function furniture(id, original, replacement, itemId) {
  if (!data.furniture[id]) return;
  const variants = placements(id, original, replacement);
  const items = itemsForTile(id);
  const affected = new Set(variants.filter((v) => v.changed).map((v) => v.style));
  const matches = items.filter((item) =>
    itemId === undefined ? affected.has(item.style) : item.itemId === itemId,
  );
  if (!variants.length || (!matches.length && itemId !== undefined)) return;
  const strip =
    itemId === undefined && affected.size > 1
      ? styleStrip(
          id,
          items,
          variants.map((v) => v.style),
          affected,
        )
      : undefined;
  const item =
    matches.length === 1
      ? matches[0]
      : {
          ...tileName(id),
          style: (variants.find((v) => v.changed) ?? variants[0]).style,
        };

  // A placement can have several alternate anchors for one direction.
  // Prefer the changed variant and show the opposite direction as well.
  function select(style) {
    const byDirection = new Map();
    for (const v of variants) {
      if (v.style !== style) continue;
      if (!byDirection.has(v.direction) || v.changed) byDirection.set(v.direction, v);
    }
    return [...byDirection.values()];
  }
  const selected = strip
    ? strip.styles.shown.map((style) => variants.find((v) => v.style === style && v.changed))
    : select(item.style);
  if (!selected.length) return;
  const control =
    !strip &&
    variants.find(
      (v) =>
        !affected.has(v.style) &&
        v.style !== item.style &&
        v.width === selected[0].width &&
        v.height === selected[0].height,
    );
  const shown = control ? [...selected, ...select(control.style)] : selected;
  const x = 2081,
    y = 190,
    cells = [];
  const gap = strip ? 1 : 3;
  const padding = strip ? 0 : 2;
  const width = shown.reduce((sum, s) => sum + s.width + gap, 2 * padding - gap);
  const ceiling = shown.some((s) => s.anchorTop) ? 1 : 0;
  const floor = shown.some((s) => s.anchorBottom) ? 1 : 0;
  const height = ceiling + Math.max(...shown.map((s) => s.height)) + floor;
  let left = x + padding;
  for (const s of shown) {
    const top = floor ? y + height - floor - s.height : y + ceiling;
    s.rects.forEach((rect, i) => {
      const tx = left + (i % s.width),
        ty = top + Math.floor(i / s.width);
      if (s.anchorWall) cells.push({ x: tx, y: ty, wallId: 4 });
      cells.push({ x: tx, y: ty, blockId: id, rect });
    });
    left += s.width + gap;
  }
  for (let dx = 0; dx < width; dx++) {
    if (ceiling) cells.push({ x: x + dx, y, blockId: 30 });
    if (floor) cells.push({ x: x + dx, y: y + height - 1, blockId: 30 });
  }
  const boxes = selected.flatMap((s) => s.rects.map((rect) => rect.slice(0, 4)));
  const directions = ["PlaceLeft", "PlaceRight"].every((direction) =>
    selected.some((s) => s.direction === direction),
  );
  return {
    cells,
    width,
    height,
    x,
    y,
    boxes,
    meta: { ...(strip ?? item), directions: !strip && directions, hasControl: !!control },
  };
}

export async function terrainScene({ cwd, type, key, original, replacement, itemId }) {
  const match = /^Images\/(Tiles|Wall)_(\d+)$/.exec(key);
  if (!match || (type === "wall") !== (match[1] === "Wall")) return;
  if (original.width !== replacement.width || original.height !== replacement.height) return;
  const id = +match[2];
  if (type === "furniture" || (type === "block" && id === 80)) {
    if ([373, 374, 375, 461, 709].includes(id)) return { particles: true };
    const rects = staticRects(id, original);
    if (rects) return staticSample(id, rects, original, replacement, itemId);
  }
  const scene = type === "furniture" ? furniture(id, original, replacement, itemId) : terrain(type, id);
  if (!scene) return;
  const { cells, width, height, boxes, meta } = scene;
  const { sheet } = loadSheets(cwd);
  const images = [original, replacement];
  const targets = images.map(() => new Surface((width + 2) * 16, (height + 2) * 16));
  // Walls have an eight-pixel overhang. Draw them behind furniture and
  // draw the support tiles last, so the feet can overlap the floor.
  const byPosition = new Map();
  for (const cell of cells) {
    const key = cell.x + "," + cell.y;
    byPosition.set(key, { ...byPosition.get(key), ...cell });
  }
  const at = (x, y) => byPosition.get(x + "," + y) ?? {};
  cells.sort((a, b) => Number(!!b.wallId) - Number(!!a.wallId) || a.y - b.y || a.x - b.x);
  for (const { x, y, blockId, wallId, rect } of cells) {
    const kind = wallId ? "walls" : "tiles";
    const tile = wallId ?? blockId;
    const size = wallId ? 32 : 16;
    const frame = rect ?? frameChoices(kind, tile, x, y, at)?.[variantAt(x, y)];
    if (!frame) return;
    // TileDrawing.GetTileDrawData extends beam and thorn sprites below the cell.
    const beam = blockId === 124 || (blockId >= 574 && blockId <= 578);
    const height = beam || [32, 69, 352].includes(blockId) ? 18 : size;
    const [sx, sy, w = size, h = height, top = wallId ? -8 : 0] = frame;
    const dx = (x - scene.x + 1) * 16 - (w - 16) / 2;
    const dy = (y - scene.y + 1) * 16 + top;
    const main = tile === id && !!wallId === (type === "wall");
    const base = main ? original : sheet(kind, tile);
    if (!base || !inside(base, [sx, sy, w, h])) return;
    targets.forEach((target, i) => target.drawImage(main ? images[i] : base, sx, sy, w, h, dx, dy, w, h));
  }
  const [before, after] = targets.map(encodePng);
  return { frames: [{ before, after, boxes }], ...meta };
}
