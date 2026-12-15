import { decodePng, encodePng } from "../.pi/lib/art-png.ts";
import { readFileSync } from "node:fs";

export function straightAlpha(rgba: Buffer) {
  let lost = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3];
    if (Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) > alpha) lost++;
    for (let c = i; c < i + 3; c++)
      rgba[c] = alpha ? Math.min(255, Math.round((rgba[c] * 255) / alpha)) : 0;
  }
  return lost;
}

// A tiny bitmap alphabet keeps the numbered contact sheet independent of fonts and WASM.
const glyphs: Record<string, string> = {
  "0": "75557",
  "1": "26227",
  "2": "71747",
  "3": "71717",
  "4": "55711",
  "5": "74717",
  "6": "74757",
  "7": "71111",
  "8": "75757",
  "9": "75717",
  V: "55552",
  W: "55577",
  x: "05025",
  "#": "57575",
  "/": "11244",
  ".": "00002",
};
export function sheet(rows: { id: number; source: string; png: string }[]) {
  const cols = Math.min(rows.length, 3),
    width = cols * 330,
    height = Math.ceil(rows.length / cols) * 248;
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < rgba.length; i += 4) rgba.writeUInt32BE(0x252932ff, i);
  function label(x: number, y: number, value: string) {
    for (const c of value) {
      const bits = glyphs[c];
      if (bits)
        for (let j = 0; j < 10; j++)
          for (let k = 0; k < 6; k++)
            if (+bits[j >> 1] & (4 >> (k >> 1)))
              rgba.writeUInt32BE(0xffffffff, 4 * ((y + j) * width + x + k));
      x += 8;
    }
  }
  const scales = rows.map(({ id, source, png }, i) => {
    const image = decodePng(readFileSync(png)),
      w = image.width,
      h = image.height;
    const max = Math.min(310 / w, 190 / h),
      scale = max >= 1 ? Math.min(8, Math.floor(max)) : max;
    const left = (i % cols) * 330,
      top = Math.floor(i / cols) * 248;
    label(
      left + 10,
      top + 6,
      "#" + id + " " + (source === "vanilla" ? "V" : "W" + source),
    );
    label(left + 10, top + 228, w + "x" + h + "  x" + Number(scale.toFixed(5)));
    const dw = Math.max(1, Math.floor(w * scale)),
      dh = Math.max(1, Math.floor(h * scale));
    for (let y = 0; y < dh; y++)
      for (let x = 0; x < dw; x++) {
        const src = (Math.floor(y / scale) * w + Math.floor(x / scale)) * 4;
        const dst =
          ((top + Math.floor((244 - dh) / 2) + y) * width +
            left +
            Math.floor((330 - dw) / 2) +
            x) *
          4;
        const a = image.rgba[src + 3] / 255;
        for (let c = 0; c < 3; c++)
          rgba[dst + c] =
            image.rgba[src + c] * a +
            (1 - a) * (((x >> 3) + (y >> 3)) % 2 ? 120 : 85);
      }
    return scale;
  });
  return { scales, bytes: encodePng({ width, height, rgba }) };
}
