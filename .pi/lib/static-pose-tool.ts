// AOTA single pose replacement, using the target's sample rectangle.
import { validCrop, type ArtCrop, type ArtSize } from "./static-art.ts";
import type { PngImage } from "./art-png.ts";
export function paste(
  target: PngImage,
  [x, y, w, h]: ArtCrop,
  pose: PngImage,
  offset: ArtSize = [0, 0],
  flip = false,
  patch = false,
) {
  const [dx, dy] = offset;
  if (
    !validCrop([x, y, w, h], [target.width, target.height]) ||
    !validCrop([dx, dy, pose.width, pose.height], [w, h]) ||
    (!patch && (pose.width !== w || pose.height !== h))
  )
    throw Error("POSE_SIZE_OR_OFFSET");
  for (let r = 0; r < pose.height; r++)
    for (let c = 0; c < pose.width; c++) {
      const src = 4 * (r * pose.width + (flip ? pose.width - 1 - c : c));
      const dest = 4 * ((y + dy + r) * target.width + x + dx + c);
      target.rgba.writeUInt32LE(pose.rgba.readUInt32LE(src), dest);
    }
}
