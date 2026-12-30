import { encodePng, MAX_IMAGE_PIXELS, type PngImage } from "./art-png.ts";
import { measureGrid, newImage } from "./static-art.ts";

export function itemEffects(
  base: PngImage,
  animation: string,
  frames: number,
  strength = 0.65,
  block?: number,
  fixedCanvas = false,
): { frames: PngImage[]; issues: string[] } {
  if (!["pulse", "glow", "shine", "twinkle"].includes(animation))
    throw Error("INVALID_ANIMATION: Choose pulse, glow, shine or twinkle.");
  if (!Number.isInteger(frames) || frames < 2 || frames > 64)
    throw Error("INVALID_FRAMES: Set frames to an integer from 2 to 64.");
  if (!Number.isFinite(strength) || strength <= 0 || strength > 1)
    throw Error("INVALID_STRENGTH: Set strength above 0 and at most 1.");

  const { width, height, rgba } = base;
  const limit = () =>
    Error("ITEM_TOO_LARGE: Reduce frame count or image dimensions.");
  if (width * height * frames > MAX_IMAGE_PIXELS) throw limit();
  const png = encodePng(base);
  let grid;
  try {
    grid = measureGrid(png, block);
  } catch {
    throw Error(
      "INVALID_GRID: Use a block size that matches the source pixels.",
    );
  }
  const {
    block: b,
    origin: [ox, oy],
  } = grid;
  const offset = (x: number, y: number) => 4 * (y * width + x);
  const visible = (x: number, y: number) =>
    x >= 0 && x < width && y >= 0 && y < height && rgba[offset(x, y) + 3] > 0;
  let left = width,
    top = height,
    right = 0,
    bottom = 0;
  let interiors = 0,
    peak = 0,
    peakInterior = 0;
  const luma = (i: number) =>
    0.3 * rgba[i] + 0.59 * rgba[i + 1] + 0.11 * rgba[i + 2];
  const inside = (x: number, y: number) =>
    visible(x - b, y) &&
    visible(x + b, y) &&
    visible(x, y - b) &&
    visible(x, y + b);
  for (let y = oy; y < height; y += b)
    for (let x = ox; x < width; x += b) {
      if (!visible(x, y)) continue;
      const level = luma(offset(x, y));
      peak = Math.max(peak, level);
      if (inside(x, y)) {
        interiors++;
        peakInterior = Math.max(peakInterior, level);
      }
      left = Math.min(left, x);
      right = Math.max(right, x + b);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + b);
    }
  if (!right)
    throw Error("EMPTY_ITEM: Provide a PNG with visible item pixels.");

  const w = (right - left) / b,
    h = (bottom - top) / b;
  const pulse = animation === "pulse";
  const growth = (size: number) =>
    pulse ? Math.max(1, Math.round(size * strength * 0.12)) : 0;
  const dx = growth(w),
    dy = growth(h);
  let px = Math.max(0, dx - Math.floor(Math.min(left, width - right) / b)) * b;
  let py = Math.max(0, dy - Math.floor(Math.min(top, height - bottom) / b)) * b;
  // A replacement cannot grow into a neighboring frame. Pulse inward when
  // the available margins cannot accommodate the full outward motion.
  const inward = fixedCanvas && (px > 0 || py > 0);
  if (inward) px = py = 0;
  // Leave at least one logical cell on each axis, including tiny icons.
  const offsetX = inward ? -Math.min(dx, Math.floor((w - 1) / 2)) : dx;
  const offsetY = inward ? -Math.min(dy, Math.floor((h - 1) / 2)) : dy;
  const fw = width + 2 * px,
    fh = height + 2 * py;
  if (fw * fh * frames > MAX_IMAGE_PIXELS) throw limit();
  const issues: string[] = [];
  if (pulse && (Math.min(w, h) < 8 || (frames > 3 && Math.max(dx, dy) === 1)))
    issues.push(
      "Pulse has coarse steps on this small sprite. Try glow to animate brightness instead.",
    );

  const output = Array.from({ length: frames }, (_, i) => {
    const t = i / frames;
    const wave = Math.sin(Math.PI * t) ** 2;
    const frame = pulse
      ? newImage(fw, fh)
      : { width, height, rgba: Buffer.from(rgba) };
    const gx = Math.round(offsetX * wave),
      gy = Math.round(offsetY * wave);
    // Stretch the visible bounds equally on both sides. Sample logical cell centers.
    for (let y = -gy; y < h + gy; y++)
      for (let x = -gx; x < w + gx; x++) {
        const sx = left + b * Math.floor(((x + gx + 0.5) * w) / (w + 2 * gx));
        const sy = top + b * Math.floor(((y + gy + 0.5) * h) / (h + 2 * gy));
        if (!visible(sx, sy)) continue;
        const src = offset(sx, sy);
        let color = rgba.readUInt32BE(src);
        if (!pulse) {
          if (interiors && !inside(sx, sy)) continue;
          let light = wave * 0.48;
          if (animation === "shine") {
            const distance = (x + 0.5) / w + (0.35 * (y + 0.5)) / h - 1.35 * t;
            light = Math.max(0, 1 - Math.abs(distance) / 0.22);
          } else if (animation === "twinkle") {
            const brightest = interiors ? peakInterior : peak;
            if (luma(src) < brightest * 0.55) continue;
            const phase = ((x * 73 + y * 151 + x * y * 17) % 101) / 101;
            light = Math.max(0, Math.cos(2 * Math.PI * (phase - t))) ** 16;
          }
          const brighten = (c: number) =>
            Math.round(c + (255 - c) * strength * light);
          color =
            brighten(rgba[src]) * 0x1000000 +
            brighten(rgba[src + 1]) * 0x10000 +
            brighten(rgba[src + 2]) * 256 +
            rgba[src + 3];
        }
        for (let j = 0; j < b; j++)
          for (let k = 0; k < b; k++)
            frame.rgba.writeUInt32BE(
              color,
              4 * ((py + top + b * y + j) * fw + px + left + b * x + k),
            );
      }
    return frame;
  });
  return { frames: output, issues };
}
