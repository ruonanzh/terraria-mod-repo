import assert from "node:assert/strict";
import test from "node:test";
import { crc32, deflateSync } from "node:zlib";
import { decodePng, encodePng as encodeGridPng } from "../.pi/lib/art-png.ts";
import {
  prepareStaticReference,
  createPaletteSwatch,
  padComparison,
  measureGrid,
  processStatic,
  recolorStatic,
  checkStatic,
} from "../.pi/lib/static-art.ts";
const native =
  (process.platform === "darwin" && process.arch === "arm64") ||
  (process.platform === "win32" && process.arch === "x64") ||
  Boolean(process.env.UNFAKE_BIN);
const dark = [20, 30, 40, 255],
  orange = [228, 124, 50, 255],
  clear = [0, 0, 0, 0];
const black = [0, 0, 0, 255];

function image(width, height, pixel) {
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) rgba.set(pixel(x, y), 4 * (y * width + x));
  }
  return { width, height, rgba };
}

function at(img, x, y) {
  const index = 4 * (y * img.width + x);
  return [...img.rgba.subarray(index, index + 4)];
}

function fixturePng({ width, depth, type, rows, palette, transparency }) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(rows.length, 4);
  header.set([depth, type], 8);
  const chunk = (name, bytes) => {
    const data = Buffer.concat([Buffer.from(name), Buffer.from(bytes)]);
    const length = Buffer.alloc(4);
    const crc = Buffer.alloc(4);
    length.writeUInt32BE(bytes.length);
    crc.writeUInt32BE(crc32(data));
    return Buffer.concat([length, data, crc]);
  };
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    ...(palette ? [chunk("PLTE", palette)] : []),
    chunk("tRNS", transparency),
    chunk("IDAT", deflateSync(Buffer.from(rows.flatMap((row) => [0, ...row])))),
    chunk("IEND", []),
  ]);
}

test("player PNG decoding keeps indexed transparency at every supported packing and RGB color keys", () => {
  for (const depth of [1, 2, 4, 8]) {
    const stride = Math.ceil((9 * depth) / 8);
    const packed = Array(stride).fill(0);
    for (const x of [1, 4, 8])
      packed[Math.floor((x * depth) / 8)] |=
        1 << (8 - depth - ((x * depth) % 8));
    const png = fixturePng({
      width: 9,
      depth,
      type: 3,
      rows: [packed, packed],
      palette: [...dark.slice(0, 3), ...orange.slice(0, 3)],
      transparency: [160],
    });
    const decoded = decodePng(png);
    assert.deepEqual(at(decoded, 0, 0), [20, 30, 40, 160]);
    assert.deepEqual(at(decoded, 1, 0), orange);
    assert.deepEqual(at(decoded, 7, 1), [20, 30, 40, 160]);
    assert.deepEqual(at(decoded, 8, 1), orange);
  }
  const rgb = fixturePng({
    width: 2,
    depth: 8,
    type: 2,
    rows: [[20, 30, 40, 228, 124, 50]],
    transparency: [0, 20, 0, 30, 0, 40],
  });
  assert.deepEqual(at(decodePng(rgb), 0, 0), [20, 30, 40, 0]);
  assert.deepEqual(at(decodePng(rgb), 1, 0), orange);
});

test("the game reference has centered integer pixels and the separate swatch uses only supplied colors", () => {
  const sample = image(24, 24, (x, y) => (x === 0 && y === 0 ? dark : orange));
  const prepared = prepareStaticReference(encodeGridPng(sample), [1024, 1024]);
  assert.deepEqual(prepared.geometry, {
    canvas: [1024, 1024],
    size: [24, 24],
    crop: [8, 8, 1008, 1008],
    scale: 42,
  });
  const ref = decodePng(prepared.png);
  assert.deepEqual(at(ref, 7, 8), clear);
  assert.deepEqual(at(ref, 8, 8), dark);
  assert.deepEqual(at(ref, 49, 49), dark);
  assert.deepEqual(at(ref, 50, 49), orange);
  assert.deepEqual(at(ref, 1016, 1015), clear);
  const swatch = decodePng(createPaletteSwatch(["#34ABCD", "#123456"]));
  assert(swatch.width >= 32 && swatch.height >= 32);
  const colors = new Set();
  for (let i = 0; i < swatch.rgba.length; i += 4)
    colors.add(swatch.rgba.toString("hex", i, i + 4));
  assert.deepEqual(colors, new Set(["34abcdff", "123456ff"]));
  const zoom = decodePng(padComparison(encodeGridPng(sample), undefined, 2));
  assert.deepEqual(
    [zoom.width, zoom.height, at(zoom, 1, 1), at(zoom, 2, 1)],
    [48, 48, dark, orange],
  );
});

const png = (w, h, fn) => encodeGridPng(image(w, h, fn));

test("native map preserves irregular pixels, hidden RGB and alpha", () => {
  const source = png(5, 3, (x, y) => (x === y ? dark : [228, 124, 50, x * 50]));
  const mask = png(5, 3, (x) => (x === 4 ? clear : [0, 0, 0, 1]));
  const map = { "#E47c32": "#aaBBcc" };
  const out = decodePng(recolorStatic(source, { mode: "map", map, mask }));
  const expected = image(5, 3, (x, y) =>
    x === y
      ? dark
      : x && x !== 4
        ? [170, 187, 204, x * 50]
        : [228, 124, 50, x * 50],
  );
  assert.equal(out.width, 5);
  assert.equal(out.height, 3);
  assert.deepEqual(out.rgba, expected.rgba);
  const noop = recolorStatic(source, {
    mode: "map",
    map: { "#abcdef": "#ffffff" },
  });
  assert.deepEqual(decodePng(noop).rgba, decodePng(source).rgba);
});

test("hue preserves HSL saturation and lightness including grayscale", () => {
  const source = png(2, 1, (x) =>
    x ? [88, 88, 88, 255] : [202, 102, 130, 47],
  );
  const out = decodePng(
    recolorStatic(source, { mode: "hue", targetColor: "#123422" }),
  );
  assert.deepEqual(at(out, 0, 0), [102, 202, 149, 47]);
  assert.deepEqual(at(out, 1, 0), [88, 88, 88, 255]);
});

test("gradient uses weighted RGB brightness across evenly spaced stops", () => {
  const source = png(
    4,
    1,
    (x) =>
      [black, [255, 0, 0, 50], [128, 128, 128, 255], [255, 255, 255, 255]][x],
  );
  const out = decodePng(
    recolorStatic(source, {
      mode: "gradient",
      gradient: ["#000000", "#ff0000", "#ffffff"],
    }),
  );
  assert.deepEqual(
    [...out.rgba],
    [0, 0, 0, 255, 108, 0, 0, 50, 255, 1, 1, 255, 255, 255, 255, 255],
  );
});

test("native recolor rejects invalid options and honors cancellation", () => {
  const source = png(1, 1, () => dark);
  const hue = { mode: "hue", targetColor: "#0000ff" };
  for (const options of [
    {},
    { mode: "other" },
    { mode: "map" },
    { mode: "map", map: {} },
    { mode: "map", map: { "#123456": ["#ffffff"] } },
    { mode: "map", map: { 123456: "#ffffff" } },
    { mode: "gradient", gradient: ["#000000"] },
    { mode: "gradient", gradient: ["#ffffff", "#000000"] },
    { mode: "hue" },
    { ...hue, targetColor: "#555555" },
    { ...hue, map: {} },
    { ...hue, gradient: [] },
    { ...hue, mask: png(2, 1, () => black) },
    { ...hue, mask: Buffer.alloc(0) },
  ])
    assert.throws(
      () => recolorStatic(source, options),
      /^Error: INVALID_\w+: .+/,
    );
  assert.throws(() => recolorStatic(source, hue, AbortSignal.abort()), {
    name: "AbortError",
  });
});
test(
  "same native size can conceal a broken logical grid",
  { skip: !native },
  async () => {
    const ref = png(360, 224, (x) => (x < 20 ? orange : dark));
    const raw = png(1440, 896, (x) => (x % 8 < 4 ? orange : dark));
    const bad = png(360, 224, (x) => (x % 2 ? orange : dark));
    assert.equal(checkStatic(ref, bad).dimensions, true);
    assert.equal(checkStatic(ref, bad).mixed, 180 * 112);
    const result = await processStatic(ref, raw, {
      palette: ["#141e28", "#e47c32"],
    });
    assert.equal(result.scale, 8);
    assert.equal(checkStatic(ref, result.png).mixed, 0);
  },
);
test("one pixel reference, alpha, selection, mismatched axes and cancellation", async () => {
  const ref = png(3, 3, (x) => (x ? [20, 30, 40, 99] : orange));
  assert.equal(measureGrid(ref).block, 1);
  const mask = png(3, 3, (x) => (x === 1 ? black : clear));
  const result = await processStatic(ref, ref, {
    mask,
    recolor: { "#141e28": "#ffffff" },
  });
  assert.deepEqual(at(decodePng(result.png), 1, 0), [255, 255, 255, 99]);
  assert.deepEqual(at(decodePng(result.png), 2, 0), [20, 30, 40, 99]);
  await assert.rejects(
    processStatic(
      ref,
      png(6, 3, () => black),
      {},
    ),
    /SCALE/,
  );
  await assert.rejects(
    processStatic(ref, ref, {}, AbortSignal.abort()),
    /abort/i,
  );
});
test(
  "offset blocks retain transparent padding and report misaligned visible edges",
  { skip: !native },
  async () => {
    const cell = (x, y) =>
      x < 1 || x > 4 || y < 1 || y > 2
        ? [9, 8, 7, 0]
        : x <= 2
          ? [20, 30, 40, 99]
          : orange;
    const ref = png(6, 4, cell);
    assert.deepEqual(measureGrid(ref).origin, [1, 1]);
    assert.deepEqual(measureGrid(ref).logical, [2, 1]);
    assert.equal(measureGrid(png(5, 3, cell)).block, 2);
    const shifted = png(6, 4, (x, y) => cell(x + 1, y));
    const check = checkStatic(ref, shifted);
    assert.equal(check.styleOk, false);
    assert.equal(check.originMismatch, true);
    assert.ok(check.samples.length);
    const raw = png(12, 8, (x, y) => cell(x >> 1, y >> 1));
    const result = await processStatic(ref, raw, {
      recolor: { "#141e28": "#ffffff" },
    });
    assert.equal(result.scale, 4);
    assert.equal(checkStatic(ref, result.png).styleOk, true);
    assert.deepEqual(at(decodePng(result.png), 0, 0), [9, 8, 7, 0]);
    assert.deepEqual(at(decodePng(result.png), 1, 1), [255, 255, 255, 99]);
  },
);
test("mixed references require an explicit grid before resampling", async () => {
  const ref = png(4, 4, (x) => (x === 3 ? orange : dark));
  assert.equal(measureGrid(ref).uncertain, true);
  await assert.rejects(
    processStatic(
      ref,
      png(8, 8, () => black),
      {},
    ),
    /VERIFY_GRID/,
  );
  assert.equal(measureGrid(ref, 1).uncertain, false);
});
