import {
  checkDimensions,
  decodePng,
  encodePng,
  type PngImage,
} from "./art-png.ts";
import { unfakePixels } from "./art-unfake.ts";
type Rgb = [number, number, number];
export type ArtSize = readonly [width: number, height: number];
export type ArtCrop = readonly [
  x: number,
  y: number,
  width: number,
  height: number,
];
function isRgbHex(color: string) {
  return typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color);
}

function normalizeColor(color: string) {
  if (!isRgbHex(color)) throw new Error("Use #RRGGBB for colors.");
  return color.toLowerCase();
}

export function normalizePalette(palette: readonly string[]): string[] {
  if (!palette.length)
    throw new Error("The palette must contain at least one color.");
  return [...new Set(palette.map(normalizeColor))];
}

function rgb(color: string): Rgb {
  const [r, g, b] = Buffer.from(color.slice(1), "hex");
  return [r, g, b];
}

type RecolorOptions = {
  mode?: "map" | "hue" | "gradient";
  map?: Record<string, string>;
  targetColor?: string;
  gradient?: string[];
  mask?: Buffer;
};

function recolorColor(value: string) {
  if (!isRgbHex(value))
    throw Error("INVALID_COLOR: Use #RRGGBB for each color.");
  return rgb(value);
}

// Rec. 709 weights on encoded RGB channels, normalized to [0, 1].
function brightness([r, g, b]: Rgb) {
  return (2126 * r + 7152 * g + 722 * b) / 2550000;
}

function colorTransform(
  options: RecolorOptions,
): (pixel: Rgb) => number[] | undefined {
  const { mode, map, targetColor, gradient } = options;
  if (
    (mode !== "map" && map !== undefined) ||
    (mode !== "hue" && targetColor !== undefined) ||
    (mode !== "gradient" && gradient !== undefined)
  )
    throw Error(
      "INVALID_OPTIONS: Supply only the color inputs for the selected mode.",
    );
  switch (mode) {
    case "map": {
      if (
        !map ||
        typeof map !== "object" ||
        Array.isArray(map) ||
        !Object.keys(map).length
      )
        throw Error(
          "INVALID_MAP: Provide at least one #RRGGBB to #RRGGBB pair.",
        );
      const replacements = new Map<string, Rgb>();
      for (const [from, to] of Object.entries(map)) {
        const key = recolorColor(from).join(",");
        if (replacements.has(key))
          throw Error("INVALID_MAP: Specify each source color only once.");
        replacements.set(key, recolorColor(to));
      }
      return (pixel) => replacements.get(pixel.join(","));
    }
    case "hue": {
      if (!targetColor)
        throw Error("INVALID_TARGET_COLOR: Provide targetColor as #RRGGBB.");
      const target = recolorColor(targetColor);
      const low = Math.min(...target);
      const span = Math.max(...target) - low;
      if (!span)
        throw Error(
          "INVALID_TARGET_COLOR: Choose a non-gray targetColor with a defined hue.",
        );
      // HSL saturation and lightness depend only on the channel extrema.
      return (pixel) => {
        const min = Math.min(...pixel);
        const range = Math.max(...pixel) - min;
        return target.map((c) => min + Math.round(((c - low) * range) / span));
      };
    }
    case "gradient": {
      if (!Array.isArray(gradient) || gradient.length < 2)
        throw Error("INVALID_GRADIENT: Provide at least two #RRGGBB stops.");
      const stops = Array.from(gradient, recolorColor);
      if (
        stops.some(
          (stop, i) => i > 0 && brightness(stop) < brightness(stops[i - 1]),
        )
      )
        throw Error("INVALID_GRADIENT: Order stops from dark to light.");
      return (pixel) => {
        const position = brightness(pixel) * (stops.length - 1);
        const i = Math.min(Math.floor(position), stops.length - 2);
        return stops[i].map((c, j) =>
          Math.round(c + (stops[i + 1][j] - c) * (position - i)),
        );
      };
    }
    default:
      throw Error("INVALID_MODE: Choose map, hue or gradient.");
  }
}

export function recolorStatic(
  reference: Buffer,
  options: RecolorOptions,
  signal?: AbortSignal,
): Buffer {
  signal?.throwIfAborted();
  const transform = colorTransform(options ?? {});
  const source = decodePng(reference);
  let mask: PngImage | undefined;
  if (options.mask !== undefined) {
    try {
      mask = decodePng(options.mask);
    } catch {
      throw Error("INVALID_MASK: Provide a valid PNG mask.");
    }
    if (mask.width !== source.width || mask.height !== source.height)
      throw Error("INVALID_MASK: Match the reference width and height.");
  }
  const { rgba } = source;
  for (let i = 0; i < rgba.length; i += 4) {
    if (!rgba[i + 3] || (mask && !mask.rgba[i + 3])) continue;
    const replacement = transform([rgba[i], rgba[i + 1], rgba[i + 2]]);
    if (replacement) rgba.set(replacement, i);
  }
  signal?.throwIfAborted();
  return encodePng(source);
}

function compositeOver(image: PngImage, background: Rgb) {
  for (let i = 0; i < image.rgba.length; i += 4) {
    const alpha = image.rgba[i + 3] / 255;
    if (alpha === 1) continue;
    for (let channel = 0; channel < 3; channel++) {
      image.rgba[i + channel] = Math.round(
        image.rgba[i + channel] * alpha + background[channel] * (1 - alpha),
      );
    }
    image.rgba[i + 3] = 255;
  }
}

export function newImage(width: number, height: number): PngImage {
  checkDimensions(width, height);
  return { width, height, rgba: Buffer.alloc(4 * width * height) };
}

export function fitReference(png: Buffer, size?: number[]) {
  if (!size) return png;
  const [width, height] = size;
  const source = decodePng(png);
  if (source.width === width && source.height === height) return png;
  const scale = Math.min(width / source.width, height / source.height);
  const w = Math.max(1, Math.round(source.width * scale));
  const h = Math.max(1, Math.round(source.height * scale));
  return encodePng(resizeNearest(source, width, height, w, h));
}

// A full-sheet preview fills its rounded output dimensions without padding.
export function resizeNearest(
  source: PngImage,
  width: number,
  height: number,
  w = width,
  h = height,
) {
  const target = newImage(width, height);
  const dx = Math.floor((width - w) / 2);
  const dy = Math.floor((height - h) / 2);
  for (let y = 0; y < h; y++) {
    const row = Math.floor((y * source.height) / h) * source.width;
    for (let x = 0; x < w; x++) {
      const from = 4 * (row + Math.floor((x * source.width) / w));
      source.rgba.copy(
        target.rgba,
        4 * ((dy + y) * width + dx + x),
        from,
        from + 4,
      );
    }
  }
  return target;
}

export function blitNearest(
  target: PngImage,
  source: PngImage,
  x: number,
  y: number,
  scale: number,
) {
  const stride = 4 * target.width;
  const row = Buffer.alloc(4 * source.width * scale);
  for (let sy = 0; sy < source.height; sy++) {
    for (let sx = 0; sx < source.width; sx++) {
      const from = 4 * (sy * source.width + sx);
      row.fill(
        source.rgba.subarray(from, from + 4),
        4 * sx * scale,
        4 * (sx + 1) * scale,
      );
    }
    for (let repeat = 0; repeat < scale; repeat++) {
      row.copy(target.rgba, (y + sy * scale + repeat) * stride + 4 * x);
    }
  }
}

export interface StaticGeometry {
  canvas: ArtSize;
  size: ArtSize;
  crop: ArtCrop;
  scale: number;
}

export function referenceGeometry(
  size: ArtSize,
  canvas: ArtSize,
): StaticGeometry {
  checkDimensions(...size);
  checkDimensions(...canvas);
  const scale = Math.floor(Math.min(canvas[0] / size[0], canvas[1] / size[1]));
  if (Math.min(...canvas) < 32 || scale < 1)
    throw new Error(
      "The reference canvas must be at least 32 px per side and contain the source.",
    );
  const width = size[0] * scale;
  const height = size[1] * scale;
  const x = Math.floor((canvas[0] - width) / 2);
  const y = Math.floor((canvas[1] - height) / 2);
  return { canvas, size, crop: [x, y, width, height], scale };
}

export function prepareStaticReference(
  source: Buffer,
  canvas: ArtSize,
  backgroundColor?: string,
) {
  const image = decodePng(source);
  const geometry = referenceGeometry([image.width, image.height], canvas);
  const {
    crop: [x, y],
    scale,
  } = geometry;
  const target = newImage(...canvas);
  if (backgroundColor !== undefined) {
    const color = rgb(normalizeColor(backgroundColor));
    target.rgba.fill(Buffer.from([...color, 255]));
    compositeOver(image, color);
  }
  blitNearest(target, image, x, y, scale);
  return { png: encodePng(target), geometry };
}

export function createPaletteSwatch(palette: readonly string[]): Buffer {
  const colors = normalizePalette(palette);
  const columns = Math.ceil(Math.sqrt(colors.length));
  const rows = Math.ceil(colors.length / columns);
  const cells = newImage(columns, rows);
  for (let i = 0; i < columns * rows; i++) {
    cells.rgba.set(
      [...rgb(colors[Math.min(i, colors.length - 1)]), 255],
      4 * i,
    );
  }
  const tile = 64;
  const target = newImage(columns * tile, rows * tile);
  blitNearest(target, cells, 0, 0, tile);
  return encodePng(target);
}

export function enlargePng(source: Buffer, scale: number): Buffer {
  return padComparison(source, undefined, scale);
}

export function padComparison(
  source: Buffer,
  reference?: Buffer,
  scale = 1,
): Buffer {
  if (!Number.isSafeInteger(scale) || scale < 1)
    throw new Error("Preview scale must be a positive integer.");
  const left = decodePng(source);
  const right = reference && decodePng(reference);
  const width = left.width + (right ? 2 + right.width : 0);
  const height = Math.max(left.height, right ? right.height : 0);
  const result = newImage(width * scale, height * scale);
  blitNearest(
    result,
    left,
    0,
    Math.floor((height - left.height) / 2) * scale,
    scale,
  );
  if (right)
    blitNearest(
      result,
      right,
      (left.width + 2) * scale,
      Math.floor((height - right.height) / 2) * scale,
      scale,
    );
  return encodePng(result);
}
export function validCrop(
  [x, y, width, height]: ArtCrop,
  [canvasWidth, canvasHeight]: ArtSize,
) {
  return (
    [x, y, width, height].every(Number.isSafeInteger) &&
    x >= 0 &&
    y >= 0 &&
    width >= 1 &&
    height >= 1 &&
    x + width <= canvasWidth &&
    y + height <= canvasHeight
  );
}

export function matchReference(size: ArtSize, geometry: StaticGeometry) {
  const { canvas, crop, scale } = geometry;
  checkDimensions(...canvas);
  checkDimensions(...geometry.size);
  if (
    !Number.isSafeInteger(scale) ||
    scale < 1 ||
    !validCrop(crop, canvas) ||
    crop[2] !== geometry.size[0] * scale ||
    crop[3] !== geometry.size[1] * scale
  ) {
    throw new Error("Invalid reference crop geometry.");
  }
  const [width, height] = size;
  const [refWidth, refHeight] = canvas;
  const map = (value: number) => (value * width) / refWidth;
  const cropScaled: ArtCrop = [
    map(crop[0]),
    map(crop[1]),
    map(crop[2]),
    map(crop[3]),
  ];
  const scaleScaled = (scale * width) / refWidth;
  if (
    width * refHeight !== height * refWidth ||
    scaleScaled < 1 ||
    !validCrop(cropScaled, size)
  ) {
    throw new Error(
      `The raw ${size.join("x")} PNG cannot map the ${canvas.join("x")} reference to an in-bounds integer crop. Supply a verified crop.`,
    );
  }
  return { crop: cropScaled, scale: scaleScaled };
}

export function cropPixels(source: PngImage, [x, y, w, h]: ArtCrop): PngImage {
  const image = newImage(w, h);
  for (let row = 0; row < h; row++) {
    const offset = 4 * ((y + row) * source.width + x);
    source.rgba.copy(image.rgba, 4 * row * w, offset, offset + w * 4);
  }
  return image;
}

function colorDistance(a: Rgb, b: Rgb) {
  return Math.max(
    Math.abs(a[0] - b[0]),
    Math.abs(a[1] - b[1]),
    Math.abs(a[2] - b[2]),
  );
}

function isMagentaBackground([r, g, b]: Rgb) {
  return r - g > 55 && b - g > 50 && r > 115 && b > 100;
}

export function selectStaticChromaKey(palette?: readonly string[]) {
  const colors = (palette ? normalizePalette(palette) : []).map(rgb);
  if (!colors.some(isMagentaBackground)) return "#ff00ff";
  const options = ["#00ff00", "#00ffff", "#0000ff", "#ffff00", "#ff0000"];
  const [best] = options
    .map((key) => ({
      key,
      distance: Math.min(
        ...colors.map((color) => colorDistance(color, rgb(key))),
      ),
    }))
    .sort((a, b) => b.distance - a.distance);
  if (best.distance <= 32)
    throw new Error(
      "Select a background key well separated from the approved palette.",
    );
  return best.key;
}

export function validateChromaKey(
  color: string,
  protectedPalette: readonly string[],
) {
  const chromaKey = normalizeColor(color);
  const protectedColors = protectedPalette.map(rgb);
  const key = rgb(chromaKey);
  const distance = Math.min(
    ...protectedColors.map((entry) => colorDistance(entry, key)),
  );
  if (
    distance === 0 ||
    (chromaKey === "#ff00ff" && protectedColors.some(isMagentaBackground))
  ) {
    throw new Error(
      "The background key overlaps the palette or outline color.",
    );
  }
  const tolerance = Math.min(32, Math.floor((distance - 1) / 2));
  const isBackground =
    chromaKey === "#ff00ff"
      ? isMagentaBackground
      : (entry: Rgb) => colorDistance(entry, key) <= tolerance;
  return { chromaKey, isBackground };
}
/** Test a native pixel lattice. Transparent RGB values do not affect the rendered texture. */
// The first visible row and column must start full cells on a uniform grid.
function visibleOrigin(
  { width, height, rgba }: PngImage,
  block: number,
): ArtSize {
  if (block === 1) return [0, 0];
  let left = width,
    top = height;
  for (let i = 0; i < rgba.length; i += 4)
    if (rgba[i + 3]) {
      left = Math.min(left, (i / 4) % width);
      top = Math.min(top, Math.floor(i / 4 / width));
      if (!left && !top) break;
    }
  return left === width ? [0, 0] : [left % block, top % block];
}
function inspectGrid(
  { width, height, rgba }: PngImage,
  block: number,
  [ox, oy]: ArtSize,
) {
  let mixed = 0,
    visible = 0,
    partial = 0;
  const samples: number[][] = [];
  for (let y = oy ? oy - block : 0; y < height; y += block)
    for (let x = ox ? ox - block : 0; x < width; x += block) {
      if (x < 0 || y < 0 || x + block > width || y + block > height) {
        let seen = false;
        for (let j = Math.max(0, y); j < Math.min(height, y + block); j++)
          for (let i = Math.max(0, x); i < Math.min(width, x + block); i++)
            if (rgba[4 * (width * j + i) + 3]) seen = true;
        if (seen) {
          mixed++;
          if (samples.length < 8)
            samples.push([Math.max(0, x), Math.max(0, y)]);
        }
        continue;
      }
      const first = 4 * (width * y + x);
      let changed = false,
        seen = false;
      for (let j = 0; j < block; j++)
        for (let i = 0; i < block; i++) {
          const p = first + 4 * (j * width + i);
          const a = rgba[p + 3];
          if (a) seen = true;
          if (a && a < 255) partial++;
          if (
            (a || rgba[first + 3]) &&
            rgba.readUInt32LE(p) !== rgba.readUInt32LE(first)
          )
            changed = true;
        }
      if (seen) visible++;
      if (changed) {
        mixed++;
        if (samples.length < 8) samples.push([x, y]);
      }
    }
  return { mixed, visible, partial, samples };
}

// Compare native samples before zoom or composition. Gaps are not sprite pixels.
export function previewGrid(
  image: PngImage,
  original?: PngImage,
  cells?: readonly ArtCrop[],
) {
  if (original && (original.width !== image.width || original.height !== image.height)) {
    original = undefined;
    cells = undefined;
  }
  let visible = false;
  let mixed = false;
  for (const cell of cells?.length ? cells : [undefined]) {
    const sample = cell ? cropPixels(image, cell) : image;
    const grid = inspectGrid(sample, 2, visibleOrigin(sample, 2));
    if (grid.visible || grid.mixed) visible = true;
    if (!grid.mixed) continue;
    mixed = true;
    if (!original) continue;
    const ref = cell ? cropPixels(original, cell) : original;
    const native = inspectGrid(ref, 2, visibleOrigin(ref, 2));
    if (native.visible && !native.mixed) return { gridWarning: true };
  }
  if (!visible) {
    if (cells?.length && image.rgba.some((v, i) => i % 4 === 3 && v)) return {};
    return { notes: ["NOTE: This PNG has no visible pixels."] };
  }
  return { consistentGrid: !mixed };
}

// Adapted from the tModLoader pixel grid repair, one frame at a time.
export async function pixelateFrame(source: PngImage, signal?: AbortSignal) {
  if (!inspectGrid(source, 2, visibleOrigin(source, 2)).mixed) return source;
  const { width, height } = source;
  // Pad only the right and bottom for odd sizes. Never fit or move the subject.
  const padded =
    width % 2 || height % 2
      ? newImage(width + (width % 2), height + (height % 2))
      : source;
  if (padded !== source) blitNearest(padded, source, 0, 0, 1);
  const grid = await unfakePixels(
    padded,
    2,
    undefined,
    signal,
    undefined,
    "dominant",
  );
  signal?.throwIfAborted();
  // Unfake can pick different winners on ties. Keep the top-left sample
  // for equally frequent opaque colors so repeated frames do not flicker.
  const { rgba, width: stride } = padded;
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const dst = (y * grid.width + x) * 4;
      const i = (y * stride + x) * 8,
        j = i + stride * 4;
      const a = rgba.readUInt32BE(i),
        b = rgba.readUInt32BE(i + 4);
      const c = rgba.readUInt32BE(j),
        d = rgba.readUInt32BE(j + 4);
      // Preserve uniform translucent blocks and hidden RGB in transparent areas.
      if ((a === b && a === c && a === d) || !((a | b | c | d) & 255)) continue;
      let color = grid.rgba[dst + 3] ? grid.rgba.readUInt32BE(dst) : 0;
      if ((a & b & c & d & 255) === 255) {
        const colors = new Set([a, b, c, d]);
        if (
          colors.size === 4 ||
          (colors.size === 2 && [b, c, d].filter((v) => v === a).length === 1)
        )
          color = a;
      }
      rgba.writeUInt32BE(color, i);
      rgba.writeUInt32BE(color, i + 4);
      rgba.writeUInt32BE(color, j);
      rgba.writeUInt32BE(color, j + 4);
    }
  }
  return padded === source ? source : cropPixels(padded, [0, 0, width, height]);
}

export function measureGrid(png: Buffer, requested?: number) {
  const image = decodePng(png);
  const { width, height } = image;
  const candidate = requested ?? 2;
  if (
    !Number.isSafeInteger(candidate) ||
    candidate < 1 ||
    (candidate > Math.min(width, height) && requested !== undefined)
  )
    throw Error("INVALID_BLOCK");
  const phase = visibleOrigin(image, candidate);
  const probe = inspectGrid(image, candidate, phase);
  if (requested !== undefined && probe.mixed !== 0)
    throw Error("REFERENCE_GRID_MISMATCH");
  const block = probe.mixed === 0 && probe.visible ? candidate : 1;
  const origin: ArtSize = block === candidate ? phase : [0, 0];
  const evidence =
    block === candidate ? probe : inspectGrid(image, block, origin);
  return {
    width,
    height,
    block,
    origin,
    uncertain: requested === undefined && (!probe.visible || probe.mixed > 0),
    logical: [
      Math.floor((width - origin[0]) / block),
      Math.floor((height - origin[1]) / block),
    ],
    probe,
    visible: evidence.visible,
    partial: evidence.partial,
  };
}
export function checkStatic(
  reference: Buffer,
  png: Buffer,
  requested?: number,
) {
  const target = measureGrid(reference, requested);
  const image = decodePng(png);
  const dimensions =
    image.width === target.width && image.height === target.height;
  const grid = inspectGrid(image, target.block, target.origin);
  const actualOrigin = visibleOrigin(image, target.block);
  return {
    dimensions,
    ...grid,
    actualOrigin,
    originMismatch: actualOrigin.some((n, i) => n !== target.origin[i]),
    actual: [image.width, image.height],
    target,
    styleOk: grid.mixed === 0 && grid.visible > 0,
  };
}
export type ProcessOptions = {
  block?: number;
  crop?: ArtCrop;
  geometry?: StaticGeometry;
  palette?: string[];
  mask?: Buffer;
  recolor?: Record<string, string>;
  chromaKey?: string;
};
export async function processStatic(
  reference: Buffer,
  source: Buffer,
  options: ProcessOptions,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const {
    width,
    height,
    block,
    visible,
    origin,
    logical: [cols, rows],
    uncertain,
  } = measureGrid(reference, options.block);
  if (!visible) throw Error("EMPTY_REFERENCE");
  const raw = decodePng(source);
  const size: ArtSize = [raw.width, raw.height];
  if (
    options.geometry &&
    (options.geometry.size[0] !== width || options.geometry.size[1] !== height)
  )
    throw Error("REFERENCE_SIZE_MISMATCH");
  const crop: ArtCrop =
    options.crop ??
    (options.geometry
      ? matchReference(size, options.geometry).crop
      : [0, 0, ...size]);
  if (!validCrop(crop, size)) throw Error("INVALID_CROP");
  const scale = (crop[2] * block) / width;
  if (
    !Number.isSafeInteger(scale) ||
    scale < 1 ||
    scale !== (crop[3] * block) / height
  )
    throw Error("INVALID_LOGICAL_SCALE");
  if (uncertain && scale !== 1)
    throw Error(
      "VERIFY_GRID: Check the drawing code and specify block before resampling.",
    );
  const [ox, oy] = origin;
  const active: ArtCrop = [
    crop[0] + (ox * scale) / block,
    crop[1] + (oy * scale) / block,
    cols * scale,
    rows * scale,
  ];
  if (!validCrop(active, size)) throw Error("INVALID_GRID_ORIGIN");
  const input = cropPixels(raw, active);
  const palette = options.palette && normalizePalette(options.palette);
  const bg =
    options.chromaKey &&
    validateChromaKey(options.chromaKey, palette ?? []).isBackground;
  if (bg)
    for (let i = 0; i < input.rgba.length; i += 4) {
      const b = input.rgba;
      if (bg([b[i], b[i + 1], b[i + 2]])) b.fill(0, i, i + 4);
    }
  const mask = options.mask && decodePng(options.mask);
  if (
    mask &&
    (mask.width !== width ||
      mask.height !== height ||
      inspectGrid(mask, block, origin).mixed)
  )
    throw Error("INVALID_MASK");
  const logical = await unfakePixels(input, scale, palette, signal);
  if (logical.width !== cols || logical.height !== rows)
    throw Error("INVALID_LOGICAL_SIZE");
  const colors = new Map(
    Object.entries(options.recolor ?? {}).map(([a, b]) => [
      normalizeColor(a),
      rgb(normalizeColor(b)),
    ]),
  );
  const target = decodePng(reference);
  for (let y = oy; y + block <= height; y += block)
    for (let x = ox; x + block <= width; x += block) {
      const offset = (y * width + x) * 4;
      if (mask && !mask.rgba[offset + 3]) continue;
      const i = 4 * (((y - oy) / block) * logical.width + (x - ox) / block);
      const cell = logical.rgba.subarray(i, i + 4);
      const replacement = colors.get("#" + cell.toString("hex", 0, 3));
      if (replacement && cell[3]) cell.set(replacement);
      for (let j = 0; j < block; j++)
        target.rgba.fill(
          cell,
          offset + 4 * width * j,
          offset + 4 * (width * j + block),
        );
    }
  return { png: encodePng(target), scale, crop };
}
