import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { placements } from "../../tools/scene/placements.ts";
import { imageEdge, previewScale } from "./art-context.ts";
import { encodePng, type PngImage } from "./art-png.ts";
import { blitNearest, cropPixels, type ArtCrop, newImage } from "./static-art.ts";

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

function frameCells(key: string | undefined, stem: string, { width, height }: PngImage): ArtCrop[] | undefined {
  const table = readFileSync(new URL("../../docs/game-data/asset-frames.tsv", import.meta.url), "utf8");
  for (const row of table.split(/\r?\n/)) {
    const [name, , , , , count, fw, fh, stride] = row.split("\t");
    if (key ? name !== key : stem !== basename(name) && !stem.startsWith(basename(name) + "_")) continue;
    if (+count > 1 && +fw === width && +fh > 0 && +fh <= +stride && +count * +stride === height)
      return Array.from({ length: +count }, (_, i) => [0, i * +stride, width, +stride]);
  }
}

export function wrapSheet(path: string, key: string | undefined, images: PngImage[]) {
  const { width, height } = images[0];
  if (Math.max(width, height) < 8 * Math.min(width, height)) return;
  if (images.some(p => p.width !== width || p.height !== height)) return;
  // Only an extracted PNG has a resource name in its cache stem.
  const stem = path.match(/^\.preview\/terraria-assets-v1\/(.+)_[a-f0-9]{8}\.png$/)?.[1];
  if (!key && !stem) return;
  const tile = key ? /^Images\/Tiles_(\d+)$/.exec(key) : /^Tiles_(\d+)(?:_|$)/.exec(stem!);
  const cells = tile ? furnitureCells(+tile[1], images) : frameCells(key, stem ?? "", images[0]);
  if (!cells) return;
  const w = Math.max(...cells.map(c => c[2])), h = Math.max(...cells.map(c => c[3]));
  const columns = Math.max(1, Math.min(Math.floor(512 / w), Math.ceil(cells.length / 2)));
  const rows = Math.ceil(cells.length / columns);
  const paired = images.length === 2;
  const separation = paired ? 4 : 0;
  const gaps = rows * separation + (rows - 1) * 12;
  const scale = previewScale(columns * w, rows * h * images.length, imageEdge, imageEdge - gaps);
  if (scale < 1) return;
  const rowHeight = h * scale * images.length + separation;
  const canvas = newImage(columns * w * scale, rows * rowHeight + (rows - 1) * 12);
  cells.forEach((rect, i) => {
    const x = (i % columns) * w * scale;
    const y = Math.floor(i / columns) * (rowHeight + 12);
    images.forEach((image, side) =>
      blitNearest(canvas, cropPixels(image, rect), x, y + side * (h * scale + separation), scale),
    );
  });
  return {
    wrap: { count: cells.length, columns, unit: tile ? "styles" : "frames" },
    scale, previewWidth: canvas.width, previewHeight: canvas.height, imagePreview: encodePng(canvas),
  };
}
