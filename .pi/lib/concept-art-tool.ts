// Keep side-by-side native and nearest-neighbor views of the selected design.
import { padComparison } from "./static-art.ts";
import { MAX_IMAGE_PIXELS, readPngSize } from "./art-png.ts";
export function compareDesign(original: Buffer, result: Buffer) {
  const { width, height } = readPngSize(original);
  const pixels = (width * 2 + 2) * height;
  if (pixels > MAX_IMAGE_PIXELS) throw Error("PREVIEW_TOO_LARGE");
  const scale = Math.min(4, Math.floor(Math.sqrt(MAX_IMAGE_PIXELS / pixels)));
  return {
    native: padComparison(original, result),
    large: padComparison(original, result, scale),
    scale,
  };
}
