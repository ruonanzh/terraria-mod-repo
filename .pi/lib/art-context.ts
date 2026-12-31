// Adapted from tmodloader-mod-repo's preview grid. Scale both sheets together.
import { encodePng, type PngImage } from "./art-png.ts";
import { blitNearest, newImage, resizeNearest } from "./static-art.ts";
import { bitmapLabel } from "../../tools/asset-image.ts";

const edge = 1600;
export const imageEdge = 2000;

// One native frame, optionally paired with the same frame from the original.
export function frameRow(parts: PngImage[], maxWidth: number, maxHeight: number, maxZoom = Infinity) {
  const { width, height } = parts[0];
  const gap = parts.length > 1 ? 12 : 0;
  const scale = Math.min(maxZoom, previewScale(width, height, (maxWidth - gap) / parts.length, maxHeight));
  const w = Math.max(1, Math.floor(width * scale)), h = Math.max(1, Math.floor(height * scale));
  const canvas = newImage(parts.length * w + gap, h);
  parts.forEach((frame, i) => {
    const src = scale < 1 ? resizeNearest(frame, w, h) : frame;
    blitNearest(canvas, src, i * (w + gap), 0, Math.max(1, scale));
  });
  return { canvas, scale };
}

export function coordinateGrid(image: PngImage, block: number) {
  const { width, height } = image;
  const columns = width / block, rows = height / block;
  const left = Math.max(28, String(rows - 1).length * 8 + 10), top = 25;
  const scale = previewScale(width, height, imageEdge - left - 7, imageEdge - top - 7, 24 / block);
  const w = Math.max(1, Math.floor(width * scale)), h = Math.max(1, Math.floor(height * scale));
  const canvas = newImage(left + w + 7, top + h + 7);
  canvas.rgba.fill(Buffer.from([23, 35, 48, 255]));
  const pixels = resizeNearest(image, w, h).rgba;
  // Thin out the guides on large images so they do not cover the artwork.
  const step = Math.max(1, Math.ceil(5 / (scale * block)));
  const spacing = step * block * scale;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let color = pixels[i + 3] ? pixels.readUInt32BE(i) : 0x2a4255ff;
      if (x % spacing < 1 || y % spacing < 1) color = 0x516478ff;
      canvas.rgba.writeUInt32BE(color, 4 * ((top + y) * canvas.width + left + x));
    }
  }
  const label = bitmapLabel(canvas.rgba, canvas.width);
  const stride = step * Math.ceil(Math.max(24, String(columns - 1).length * 8 + 2) / spacing);
  for (let x = 0; x < columns; x += stride) {
    const center = left + (x + 0.5) * block * scale;
    label(Math.floor(center - String(x).length * 4) + 1, 8, String(x));
  }
  for (let y = 0; y < rows; y += stride)
    label(left - 6 - String(y).length * 8, top + Math.floor((y + 0.5) * block * scale - 5), String(y));
  return { canvas, scale, logicalGrid: { columns, rows, block } };
}

export function previewScale(
  width: number,
  height: number,
  maxWidth = edge,
  maxHeight = edge,
  minZoom = 1,
) {
  const fit = Math.min(maxWidth / width, maxHeight / height);
  return fit < 1
    ? fit
    : Math.min(Math.floor(fit), Math.max(minZoom, Math.ceil(256 / Math.min(width, height))));
}

// Both complete PNGs use the same scale. Reduce large inputs before allocating the strip.
export function imagePair(left: PngImage, right: PngImage, autoLayout = false) {
  const gap = 8;
  const limit = autoLayout ? imageEdge : edge;
  const across = previewScale(
    left.width + right.width,
    Math.max(left.height, right.height),
    limit - gap,
    limit,
  );
  const down = autoLayout
    ? previewScale(Math.max(left.width, right.width), left.height + right.height, limit, limit - gap)
    : 0;
  const stacked = down > across;
  const scale = Math.max(across, down);
  const fit = (image: PngImage) =>
    scale < 1
      ? resizeNearest(
          image,
          Math.max(1, Math.floor(image.width * scale)),
          Math.max(1, Math.floor(image.height * scale)),
        )
      : image;
  const a = fit(left),
    b = fit(right);
  const zoom = Math.max(1, scale);
  const previewWidth = stacked ? Math.max(a.width, b.width) * zoom : (a.width + b.width) * zoom + gap;
  const previewHeight = stacked ? (a.height + b.height) * zoom + gap : Math.max(a.height, b.height) * zoom;
  const strip = newImage(previewWidth, previewHeight);
  let offset = 0;
  for (const part of [a, b]) {
    const x = stacked ? Math.floor((previewWidth - part.width * zoom) / 2) : offset;
    const y = stacked ? offset : Math.floor((previewHeight - part.height * zoom) / 2);
    blitNearest(strip, part, x, y, zoom);
    offset += (stacked ? part.height : part.width) * zoom + gap;
  }
  return { scale, stacked, previewWidth, previewHeight, imagePreview: encodePng(strip) };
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
