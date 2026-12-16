// Adapted from AOTA 4d2fb22 inspectBattlePage. Preserve partial opacity and empty slots.
import type { PngImage } from "./art-png.ts";
import { cropPixels, validCrop, type ArtCrop } from "./static-art.ts";
export function cut(image: PngImage, rect: ArtCrop) {
  if (!rect || !validCrop(rect, [image.width, image.height]))
    throw Error("INVALID_CROP");
  return cropPixels(image, rect);
}
export function inspectFrame(image: PngImage, palette: readonly string[] = []) {
  const allowed = new Set(
    palette.map((color) => Number.parseInt(color.slice(1), 16)),
  );
  const counts = { transparent: 0, opaque: 0, partial: 0 };
  let paletteMismatches = 0,
    x0 = image.width,
    y0 = image.height,
    x1 = -1,
    y1 = -1;
  for (let row = 0; row < image.height; row++) {
    const start = 4 * row * image.width;
    for (let offset = start; offset < start + image.width * 4; offset += 4) {
      const opacity = image.rgba[offset + 3];
      if (opacity === 0) {
        counts.transparent++;
        continue;
      }
      if (opacity === 255) counts.opaque++;
      else counts.partial++;
      if (allowed.size && !allowed.has(image.rgba.readUIntBE(offset, 3)))
        paletteMismatches++;
      const x = (offset - start) / 4;
      x0 = Math.min(x, x0);
      y0 = Math.min(row, y0);
      x1 = Math.max(x, x1);
      y1 = Math.max(row, y1);
    }
  }
  return {
    alpha: counts,
    paletteMismatches,
    bounds: x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1],
  };
}
