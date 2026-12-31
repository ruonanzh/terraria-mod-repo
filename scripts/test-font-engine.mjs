import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pythonPath } from "../.pi/lib/pack-xnb.ts";

const python = pythonPath();
const engine = "tools/font/font.py";
const pillow = {
  skip:
    spawnSync(python, ["-IB", "-c", "import PIL"]).status !== 0 &&
    "Pillow required",
};
const run = (...args) =>
  JSON.parse(
    execFileSync(python, ["-IB", engine, ...args], {
      encoding: "utf8",
      stdio: "pipe",
    }),
  );

function files(t) {
  const dir = mkdtempSync(join(tmpdir(), "\u5b57\u4f53 XNB "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return (...names) => join(dir, ...names);
}

function numbers(format, ...values) {
  const data = Buffer.alloc(4 * values.length);
  values.forEach((v, i) => data[format](v, 4 * i));
  return data;
}
const ints = (...values) => numbers("writeInt32LE", ...values);
const floats = (...values) => numbers("writeFloatLE", ...values);
const bytes = (...values) => Buffer.from(values);
const content = "Microsoft.Xna.Framework.Content.";
const texture = content + "Texture2DReader";
const dynamic = "ReLogic.Graphics.DynamicSpriteFontReader, ReLogic";
const list = (type) => content + "ListReader`1[[" + type + ", Assembly]]";

// A single DXT3 page contains a red block and a thin stripe.
function fixture({ reader = dynamic, format = 5, x = 0 } = {}) {
  const readers = [
    reader,
    texture,
    list("Microsoft.Xna.Framework.Rectangle"),
    content + "RectangleReader",
    list("System.Char"),
    content + "CharReader",
    list("Microsoft.Xna.Framework.Vector3"),
    content + "Vector3Reader",
  ];
  const solid = bytes(...Array(8).fill(255), 0, 248, 0, 0, 0, 0, 0, 0);
  const stripe = bytes(15, 0, 15, 0, 15, 0, 15, 0, 255, 255, 0, 0, 0, 0, 0, 0);
  const body = Buffer.concat([
    bytes(readers.length),
    ...readers.flatMap((s) => [bytes(s.length), Buffer.from(s), ints(0)]),
    bytes(0, 1),
    floats(1),
    ints(24),
    Buffer.from("*"),
    ints(1),
    bytes(2),
    ints(format, 8, 4, 1, 32),
    solid,
    stripe,
    bytes(3),
    ints(3, x, 0, 4, 4, 4, 0, 4, 4, 4, 0, 4, 4),
    bytes(3),
    ints(3, 0, 10, 4, 24, 0, 10, 4, 24, 0, 10, 4, 24),
    bytes(5),
    ints(3),
    Buffer.from("A\u4e2d*"),
    bytes(7),
    ints(3),
    floats(0, 4, 2, 0, 4, 2, 0, 4, 2),
  ]);
  return Buffer.concat([
    Buffer.from("XNBw"),
    bytes(5, 1),
    ints(body.length + 10),
    body,
  ]);
}

test("font check distinguishes unsupported readers, non-fonts and corruption without Pillow", (t) => {
  const path = files(t)("\u76ee\u6807.xnb");
  const short = fixture().subarray(0, -4);
  short.writeInt32LE(short.length, 6);
  for (const [data, status] of [
    [fixture(), "ok"],
    [fixture({ reader: texture }), "wrong"],
    [fixture({ reader: "ThirdParty.Reader" }), "unknown"],
    [fixture({ format: 99 }), "unknown"],
    [fixture({ x: 6 }), "invalid"],
    [short, "invalid"],
    [fixture().subarray(0, -4), "invalid"],
  ]) {
    writeFileSync(path, data);
    const result = execFileSync(python, ["-IBS", engine, "check", path]);
    assert.deepEqual(JSON.parse(result), { status });
  }
});

test(
  "replace only mapped glyphs, preserve missing glyphs and discard unused pages",
  pillow,
  (t) => {
    const path = files(t);
    const source = path("\u6e90.xnb"),
      font = path("\u5b57\u4f53.ttf"),
      out = path("\u65b0.xnb");
    writeFileSync(source, fixture());
    execFileSync(python, [
      "-IB",
      "-c",
      "from PIL import ImageFont; import sys; open(sys.argv[1], 'wb').write(ImageFont.load_default(size=20).font_bytes)",
      font,
    ]);
    const replace = (...args) =>
      run("replace", "--target", source, "--font", font, "--out", out, ...args);
    const selected = replace("--characters", "AA\u4e2d🪴");
    assert.deepEqual(selected, { replaced: 1, preserved: 2, missing: 1 });
    const first = readFileSync(out);
    assert.equal(first[5], 1);
    assert.equal(first.readInt32LE(6), first.length);
    assert.deepEqual(run("check", out), { status: "ok" });
    const image = (input, text) => {
      const png = path("\u9884\u89c8.png");
      run("preview", "--source", input, "--text", text, "--out", png);
      return readFileSync(png);
    };
    assert.notDeepEqual(image(source, "A"), image(out, "A"));
    assert.deepEqual(image(source, "\u4e2d*"), image(out, "\u4e2d*"));
    writeFileSync(source, first);
    assert.throws(() => replace("--characters", "\u4e2d🪴"), /FONT_NO_MATCH/);
    assert.deepEqual(readFileSync(out), first);
    replace("--characters", "A");
    assert.deepEqual(readFileSync(out), first);
    assert.deepEqual(replace(), { replaced: 2, preserved: 1, missing: 0 });
    assert.deepEqual(image(source, "\u4e2d"), image(out, "\u4e2d"));
  },
);

test(
  "preview renders DXT3 glyphs with spacing, fallback and line breaks",
  pillow,
  (t) => {
    const path = files(t);
    const source = path("src.xnb"),
      png = path("out.png");
    writeFileSync(source, fixture());
    const result = run(
      "preview",
      "--source",
      source,
      "--text",
      "A\u4e2d\n😀",
      "--out",
      png,
    );
    assert.deepEqual(result, { missing: 1 });
    execFileSync(python, [
      "-IB",
      "-c",
      `
from PIL import Image
import sys
im = Image.open(sys.argv[1]).convert("RGB")
ink = [(x, y) for y in range(im.height) for x in range(im.width) if im.getpixel((x, y))[0] > 200]
x0, y0 = ink[0]
assert im.getpixel((x0, y0)) == (255, 0, 0)
scale = sum(y == y0 for x, y in ink) // 5
assert scale > 0 and len(ink) == 24 * scale**2
assert (x0 + 7 * scale, y0) in ink
assert (x0, y0 + 24 * scale) in ink
`,
      png,
    ]);
  },
);

test(
  "custom grayscale glyphs keep their advance, vertical offset and premultiplied pixels",
  pillow,
  (t) => {
    const path = files(t);
    const source = path("source.xnb"),
      out = path("custom.xnb");
    writeFileSync(source, fixture());
    execFileSync(python, [
      "-B",
      "-c",
      `
from PIL import Image
from tools.font.font import replace_glyphs
from tools.font.xnb import read
import sys
source, out = sys.argv[1:]
mask = Image.new("L", (3, 6), 127)
result = replace_glyphs(source, out, {"\u4e2d": (mask, -1, 8)})
assert result == dict(replaced=1, preserved=2, missing=0)
font = read(out)
assert font.pages[0].pixels == read(source).pages[0].pixels
page, = (page for page in font.pages if "\u4e2d" in page.glyphs)
box, crop, kern = page.glyphs["\u4e2d"]
assert box[2:] == mask.size and crop[1] == -1 and sum(kern) == 8
assert page.decode().getpixel(box[:2]) == (127, 127, 127, 127)
`,
      source,
      out,
    ]);
  },
);
