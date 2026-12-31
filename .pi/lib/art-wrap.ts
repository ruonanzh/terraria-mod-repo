import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { placements } from "../../tools/scene/placements.ts";
import { imageEdge, previewScale, zoomLabel } from "./art-context.ts";
import { encodePng, type PngImage } from "./art-png.ts";
import { blitNearest, cropPixels, type ArtCrop, newImage, resizeNearest } from "./static-art.ts";

// Use the actual PNG offsets. Keep all directions of one style together.
function furnitureCells(id: number, images: PngImage[]): ArtCrop[] | undefined {
  const { width, height } = images[0];
  const { furniture } = JSON.parse(
    readFileSync(new URL("../../docs/game-data/terrain-frames.json", import.meta.url), "utf8"),
  );
  const styles = new Map<number, number[][]>();
  for (const { style, rects } of placements(id, images[0], furniture)) {
    const group = styles.get(style) ?? [];
    group.push(...rects);
    styles.set(style, group);
  }
  if (styles.size < 2) return;
  const boxes = [...styles.values()].map((group) => {
    const x = Math.min(...group.map(r => r[0])), y = Math.min(...group.map(r => r[1]));
    const right = Math.max(...group.map(r => r[0] + r[2]));
    const bottom = Math.max(...group.map(r => r[1] + r[3]));
    return { x, y, right, bottom };
  });
  // The step includes tile gaps. The final cell can have less padding.
  function step(axis: "x" | "y", size: number) {
    const starts = [...new Set(boxes.map(b => b[axis]))].sort((a, b) => a - b);
    return starts.length > 1 ? starts[1] - starts[0] : size;
  }
  const w = step("x", width), h = step("y", height);
  const cells: ArtCrop[] = [];
  const covered = new Uint8Array(width * height);
  for (const { x, y, right, bottom } of boxes) {
    if (right > x + w || bottom > y + h) return;
    const cw = Math.min(w, width - x), ch = Math.min(h, height - y);
    for (let row = y; row < y + ch; row++) {
      const start = row * width + x;
      if (covered.subarray(start, start + cw).includes(1)) return;
      covered.fill(1, start, start + cw);
    }
    cells.push([x, y, cw, ch]);
  }
  // A sheet can have additional poses not described by the placement table.
  for (const image of images)
    for (let i = 0; i < covered.length; i++)
      if (!covered[i] && image.rgba[4 * i + 3]) return;
  return cells;
}

export function frameCells(path: string, key: string | undefined, { width, height }: PngImage, includeGap = false): ArtCrop[] | undefined {
  const stem = extractedStem(path);
  if (!key && !stem) return;
  const table = readFileSync(new URL("../../docs/game-data/asset-frames.tsv", import.meta.url), "utf8");
  for (const row of table.split(/\r?\n/)) {
    const [name, , , , , count, fw, fh, stride] = row.split("\t");
    if (key ? name !== key : stem !== basename(name) && !stem?.startsWith(basename(name) + "_")) continue;
    if (+count > 1 && +fw === width && +fh > 0 && +fh <= +stride && +count * +stride === height)
      return Array.from({ length: +count }, (_, i) => [0, i * +stride, width, includeGap ? +stride : +fh]);
  }
}

function extractedStem(path: string) {
  return path.match(/^\.preview\/terraria-assets-v1\/(.+)_[a-f0-9]{8}\.png$/)?.[1];
}

export function wrapSheet(path: string, key: string | undefined, images: PngImage[]) {
  const { width, height } = images[0];
  if (Math.max(width, height) < 8 * Math.min(width, height)) return;
  if (images.some(p => p.width !== width || p.height !== height)) return;
  // Only an extracted PNG has a resource name in its cache stem.
  const stem = extractedStem(path);
  if (!key && !stem) return;
  const tile = key ? /^Images\/Tiles_(\d+)$/.exec(key) : /^Tiles_(\d+)(?:_|$)/.exec(stem!);
  const cells = tile ? furnitureCells(+tile[1], images) : frameCells(path, key, images[0], true);
  if (!cells) return;
  const w = Math.max(...cells.map(c => c[2])), h = Math.max(...cells.map(c => c[3]));
  const grid = rowGrid(w, h, cells.length, images.length, false);
  if (grid.scale < 1) return;
  const canvas = grid.draw((side, i) => cropPixels(images[side], cells[i]));
  return {
    wrap: { count: cells.length, columns: grid.columns, unit: tile ? "styles" : "frames" },
    scale: grid.scale, previewWidth: canvas.width, previewHeight: canvas.height, imagePreview: encodePng(canvas),
  };
}

// Paired rows share the same scale and frame order. Keep short clips on one row.
function rowGrid(w: number, h: number, count: number, sides: number, animation: boolean) {
  let columns = animation && count * w <= 512
    ? count
    : Math.max(1, Math.min(Math.floor(512 / w), Math.ceil(count / 2)));
  const separation = sides === 2 ? 4 : 0;
  function zoom(cols: number) {
    const rows = Math.ceil(count / cols);
    const gaps = rows * separation + (rows - 1) * 12;
    return previewScale(cols * w, rows * h * sides, imageEdge, imageEdge - gaps, animation ? 2 : 1);
  }
  let scale = zoom(columns);
  // Large frames can fit at a higher zoom with fewer rows.
  if (animation && scale < 2) {
    for (let c = 1; c <= count; c++) {
      const candidate = zoom(c);
      if (candidate > scale) {
        scale = candidate;
        columns = c;
      }
    }
  }
  const draw = (frame: (side: number, index: number) => PngImage) => {
    const cw = Math.max(1, Math.floor(w * scale)), ch = Math.max(1, Math.floor(h * scale));
    const rowHeight = ch * sides + separation + 12;
    const canvas = newImage(columns * cw, Math.ceil(count / columns) * rowHeight - 12);
    for (let i = 0; i < count; i++) {
      const x = (i % columns) * cw, y = Math.floor(i / columns) * rowHeight;
      for (let side = 0; side < sides; side++) {
        const src = frame(side, i);
        const part = scale < 1 ? resizeNearest(src, cw, ch) : src;
        blitNearest(canvas, part, x, y + side * (ch + separation), Math.max(1, scale));
      }
    }
    return canvas;
  };
  return { columns, scale, draw };
}

export function animationGrid(groups: PngImage[][]) {
  const { width, height } = groups[0][0];
  const count = groups[0].length;
  const grid = rowGrid(width, height, count, groups.length, true);
  const canvas = grid.draw((side, i) => groups[side][i]);
  return {
    image: encodePng(canvas), zoom: zoomLabel(grid.scale), wrapped: grid.columns < count,
    columns: grid.columns, width: canvas.width, height: canvas.height,
  };
}
