// Adapted from tmodloader-mod-repo's preview grid. Scale both sheets together.
import { encodePng, type PngImage } from "./art-png.ts";
import { blitNearest, newImage, resizeNearest } from "./static-art.ts";

const edge = 1600;

export function previewScale(width: number, height: number) {
  const fit = edge / Math.max(width, height);
  return fit < 1
    ? fit
    : Math.min(Math.floor(fit), Math.ceil(256 / Math.min(width, height)));
}

export function zoomLabel(scale: number) {
  if (scale >= 1) return scale + "×";
  const percent = Math.round(scale * 100);
  return percent === 100 ? "<100%" : percent === 0 ? "<1%" : percent + "%";
}

export function bottomMargin({ width, height, rgba }: PngImage) {
  for (let i = rgba.length - 1; i >= 0; i -= 4)
    if (rgba[i]) return height - 1 - Math.floor(i / (width * 4));
}

export function marginRange(frames: PngImage[]) {
  const values = frames.map(bottomMargin).filter((n) => n !== undefined);
  if (!values.length) return;
  const low = Math.min(...values),
    high = Math.max(...values);
  return low === high ? String(low) : low + "–" + high;
}

// Each group starts on its own row. Wrap long sheets before reducing the scale.
export function comparisonImage(groups: PngImage[][]) {
  const count = groups[0].length;
  const frames = groups.flat();
  const cellWidth = Math.max(...frames.map((f) => f.width));
  const cellHeight = Math.max(...frames.map((f) => f.height));
  let columns = count;
  if (count * cellWidth > edge) {
    let best = Infinity;
    for (let c = count; c >= 1; c--) {
      const longest = Math.max(
        c * cellWidth,
        Math.ceil(count / c) * groups.length * cellHeight,
      );
      if (longest < best) {
        best = longest;
        columns = c;
      }
    }
  }
  const rowsPerGroup = Math.ceil(count / columns);
  const rows = rowsPerGroup * groups.length;
  const scale = previewScale(columns * cellWidth, rows * cellHeight);
  const scaled = (n: number) => Math.max(1, Math.floor(n * scale));
  const w = scaled(cellWidth),
    h = scaled(cellHeight);
  const gapX =
    columns < 2
      ? 0
      : Math.min(8, Math.floor((edge - w * columns) / (columns - 1)));
  const gapY =
    rows < 2
      ? 0
      : Math.min(8, Math.floor((edge - h * rows) / (rows + groups.length - 2)));
  const canvas = newImage(
    w * columns + gapX * (columns - 1),
    h * rows + gapY * (rows + groups.length - 2),
  );
  groups.forEach((parts, group) =>
    parts.forEach((frame, i) => {
      const x =
        (i % columns) * (w + gapX) + Math.floor((w - scaled(frame.width)) / 2);
      const row = group * rowsPerGroup + Math.floor(i / columns);
      const y =
        row * (h + gapY) +
        group * gapY +
        Math.floor((h - scaled(frame.height)) / 2);
      const src =
        scale < 1
          ? resizeNearest(frame, scaled(frame.width), scaled(frame.height))
          : frame;
      blitNearest(canvas, src, x, y, Math.max(1, scale));
    }),
  );
  return {
    image: encodePng(canvas),
    zoom: zoomLabel(scale),
    wrapped: columns < count,
  };
}
