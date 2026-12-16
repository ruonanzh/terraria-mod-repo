import { newImage, validCrop, type ArtSize } from "./static-art.ts";
import type { PngImage } from "./art-png.ts";
import { cut } from "./battle-art.ts";
import type { Sheet } from "./art-layout.ts";
// Explicit back-to-front placement. Dye preview uses RGB multiplication only.
export function overlay(
  size: ArtSize,
  layers: NonNullable<Sheet["layers"]>,
  frames: PngImage[],
  load: (path: string) => PngImage,
) {
  const result = newImage(...size);
  for (const layer of layers) {
    const src =
      layer.source !== undefined
        ? load(layer.source)
        : frames[layer.frame ?? 0];
    if (!src || (layer.source !== undefined && layer.frame !== undefined))
      throw Error("INVALID_LAYER");
    const image = layer.crop ? cut(src, layer.crop) : src;
    const [dx, dy] = layer.offset ?? [0, 0];
    if (!validCrop([dx, dy, image.width, image.height], size))
      throw Error("LAYER_BOUNDS");
    const tint = layer.tint ?? "#ffffff";
    if (!/^#[0-9a-f]{6}$/i.test(tint)) throw Error("INVALID_TINT");
    const rgb = Buffer.from(tint.slice(1), "hex");
    for (let y = 0; y < image.height; y++)
      for (let x = 0; x < image.width; x++) {
        const i =
            4 * (y * image.width + (layer.flip ? image.width - 1 - x : x)),
          o = 4 * ((y + dy) * result.width + x + dx);
        const a = image.rgba[i + 3] / 255,
          b = (result.rgba[o + 3] / 255) * (1 - a);
        if (!a) continue;
        for (let k = 0; k < 3; k++)
          result.rgba[o + k] = Math.round(
            (((image.rgba[i + k] * rgb[k]) / 255) * a +
              result.rgba[o + k] * b) /
              (a + b),
          );
        result.rgba[o + 3] = Math.round((a + b) * 255);
      }
  }
  return result;
}
