import assert from "node:assert/strict";
import test from "node:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import register from "../.pi/extensions/preview-2d-asset.ts";
import { decodePng, encodePng } from "../.pi/lib/art-png.ts";

function setup(t, width = 52, height = 52, layout) {
  const cwd = mkdtempSync(join(tmpdir(), "compare-png-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const cache = join(cwd, ".preview", "terraria-assets-v1"),
    modPath = "your_mods/Example";
  mkdirSync(cache, { recursive: true });
  mkdirSync(join(cwd, "tools"));
  mkdirSync(join(cwd, modPath, "pack/Content/Images"), { recursive: true });
  const png = (w, h, color) =>
    encodePng({
      width: w,
      height: h,
      rgba: Buffer.alloc(w * h * 4, Buffer.from(color)),
    });
  const compareKey = "Images/Inventory_Back";
  writeFileSync(
    join(cache, "Inventory_Back_12345678.png"),
    png(width, height, [63, 65, 151, 255]),
  );
  writeFileSync(
    join(cwd, "tools/find-game-asset-worker.ts"),
    `
    import { parentPort, workerData } from "node:worker_threads";
    import { join } from "node:path";
    const { cwd, params } = workerData;
    if (params.action !== "extract" || params.source !== "vanilla") throw Error("unexpected request");
    parentPort.postMessage(params.key === "Images/Inventory_Back"
      ? {item:{png:join(cwd,".preview/terraria-assets-v1/Inventory_Back_12345678.png"),layout:${JSON.stringify(layout)}}} : {});
  `,
  );
  let tool;
  register({
    registerTool(t) {
      tool = t;
    },
  });
  const run = (p, bound = true, signal) =>
    tool.execute("test", { type: "image", ...p }, signal, undefined, {
      cwd,
      sessionManager: {
        getEntries: () =>
          bound
            ? [{ type: "custom", customType: "mod", data: { modPath } }]
            : [],
      },
    });
  function input(w, h, source = modPath + "/draft.png") {
    const bytes = png(w, h, [123, 231, 190, 255]);
    writeFileSync(join(cwd, source), bytes);
    return { source, bytes };
  }
  return { run, tool, cwd, input, compareKey, modPath, original: join(cache, "Inventory_Back_12345678.png") };
}
function view(result) {
  assert.deepEqual(
    result.content.map((c) => c.type),
    ["text", "image"],
  );
  assert.equal(result.details.card, undefined);
  return decodePng(Buffer.from(result.content[1].data, "base64"));
}
const px = (image, x, y) => image.rgba.readUInt32BE(4 * (image.width * y + x));

test("image selects the physical frame without the gap and out copies the full source", async (t) => {
  const { run, input, compareKey, cwd, modPath } = setup(t, 22, 208, {
    frameCount: 8, frameWidth: 22, frameHeight: 24, strideY: 26,
  });
  const { source, bytes } = input(22, 208);
  const sheet = decodePng(bytes);
  sheet.rgba.fill(Buffer.from([7, 8, 9, 255]), 52 * 22 * 4, 76 * 22 * 4);
  const saved = encodePng(sheet);
  writeFileSync(join(cwd, source), saved);
  const out = modPath + "/full.png";
  const r = await run({ source, compareKey, frame: 2, out });
  assert.match(r.content[0].text, /Frame index: 2\nSource rectangle: \[0, 52, 22, 24\]/);
  const im = view(r);
  assert.equal(px(im, 0, 0), 0x3f4197ff);
  assert.equal(px(im, im.width - 1, im.height - 1), 0x070809ff);
  assert.deepEqual(readFileSync(join(cwd, out)), saved);
  assert.deepEqual(readFileSync(join(cwd, source)), saved);
  const grid = await run({ source, compareKey, frame: 2, grid: true });
  assert.match(grid.content[0].text, /11 columns × 12 rows.*2 × 2 PNG pixels/s);
  assert.doesNotMatch(grid.content[0].text, /Left:|Right:|Art Card/);
  const diagram = view(grid);
  assert.ok(diagram.rgba.includes(Buffer.from([7, 8, 9, 255])));
  assert.ok(!diagram.rgba.includes(Buffer.from([63, 65, 151, 255])));
  await assert.rejects(run({source, compareKey, frame: 8}), /INVALID_FRAME.*0 to 7/);
});

test("an image key supplies the sprite layout without adding a comparison", async (t) => {
  const { run, input } = setup(t);
  const { source } = input(22, 208);
  const key = "Images/Item_75";
  const frame = await run({ source, key, frame: 2 });
  assert.deepEqual(frame.details.rect, [0, 52, 22, 24]);
  assert.doesNotMatch(frame.content[0].text, /Left:|Right:|Comparison/);
  assert.equal(view(frame).width, 22 * frame.details.scale);
  const grid = await run({ source, key, frame: 7, grid: true });
  assert.deepEqual(grid.details.rect, [0, 182, 22, 24]);
  assert.match(grid.content[0].text, /11 columns × 12 rows/);
  assert.equal((await run({ source, key })).details.wrap.count, 8);
  const custom = input(8, 20);
  const other = await run({ source: custom.source, key, frames: 2, frame: 1 });
  assert.deepEqual(other.details.rect, [0, 10, 8, 10]);
});

test("compareKey takes priority over a layout key for a single frame", async (t) => {
  const { run, input, compareKey } = setup(t, 22, 208, {
    frameCount: 4, frameWidth: 22, frameHeight: 50, strideY: 52,
  });
  const { source } = input(22, 208);
  const args = { source, compareKey, frame: 1 };
  const both = await run({ ...args, key: "Images/Item_75" });
  assert.deepEqual(both.details.rect, [0, 52, 22, 50]);
  assert.deepEqual(view(both), view(await run(args)));
});

test("unbound frame zero and pixel grids work with a supplied vertical count", async (t) => {
  const { run, input, cwd } = setup(t);
  const {source, bytes} = input(8, 20, "local.png");
  const sheet = decodePng(bytes);
  sheet.rgba[0] = 1;
  writeFileSync(join(cwd, source), encodePng(sheet));
  const args = { source: join(cwd, source), frame: 0 };
  await assert.rejects(run(args, false), /FRAME_LAYOUT_REQUIRED: Supply key, compareKey or frames/);
  const grid = await run({ ...args, grid: true, frames: 2 }, false);
  assert.match(grid.content[0].text, /0, 0, 8, 10.*8 columns × 10 rows.*1 × 1 PNG pixels/s);
  const alone = await run({ source: args.source, grid: true }, false);
  assert.match(alone.content[0].text, /8 columns × 20 rows/);
  assert.ok(!alone.details.card);
  const large = input(2200, 90);
  const big = view(await run({source:large.source, grid:true}));
  assert.ok(Math.max(big.width,big.height) <= 2000);
});

test("only a matching vanilla grid justifies a pixelate warning, even at reduced zoom", async (t) => {
  const { run, cwd, input, compareKey, modPath, original } = setup(t, 4000, 4);
  const { source, bytes } = input(4000, 4, modPath + "/pack/Content/Images/Inventory_Back.png");
  const edit = decodePng(bytes);
  edit.rgba[4] = 99;
  const png = encodePng(edit);
  writeFileSync(join(cwd, source), png);
  const result = await run({ source });
  assert.equal(result.details.ok, true);
  assert.match(result.content[0].text, /^WARN: .*original texture.*2 × 2.*pixelate.*50%/s);
  assert.equal(view(result).rgba.includes(99), false);
  assert.deepEqual(readFileSync(join(cwd, source)), png);

  const other = await run({ source, compareKey: "Images/Missing" });
  assert.doesNotMatch(other.content[0].text, /WARN|Consistent|pixelate/);
  const different = input(8, 8);
  const tiny = decodePng(different.bytes);
  tiny.rgba[0] = 43;
  writeFileSync(join(cwd, different.source), encodePng(tiny));
  const unrelated = await run({ source: different.source, compareKey });
  assert.doesNotMatch(unrelated.content[0].text, /WARN|Consistent|pixelate/);
  const vanilla = decodePng(readFileSync(original));
  vanilla.rgba[12] = 47;
  writeFileSync(original, encodePng(vanilla));
  const mixed = await run({ source, compareKey });
  assert.doesNotMatch(mixed.content[0].text, /WARN|Consistent|pixelate/);
});

test("image and animation check each visible frame before wrapping and ignore gaps", async (t) => {
  const { run, cwd, input, compareKey } = setup(t, 8, 10, {
    frameCount: 2, frameWidth: 8, frameHeight: 4, strideY: 5,
  });
  const { source, bytes } = input(8, 10);
  const sheet = decodePng(bytes);
  sheet.rgba[4 * 8 * 4] = 42; // One pixel in the first gap.
  const cases = [{ source, compareKey }, { type: "animation", source, key: compareKey }];
  writeFileSync(join(cwd, source), encodePng(sheet));
  for (const params of cases)
    assert.doesNotMatch((await run(params)).content[0].text, /WARN|pixelate/);
  sheet.rgba[4 * 8 * 5] = 42; // First pixel in the second frame.
  writeFileSync(join(cwd, source), encodePng(sheet));
  for (const params of cases) {
    const r = await run(params);
    assert.match(r.content[0].text, /^WARN: .*pixelate/s);
    assert.equal(r.details.ok, true);
    assert.ok(r.content.some(part => part.type === "image"));
    if (params.type === "animation") assert.ok(r.details.card);
  }
});

test("a blank selected frame does not mean that the entire PNG is blank", async (t) => {
  const { cwd, run, input, compareKey } = setup(t, 8, 8, {
    frameCount: 2, frameWidth: 8, frameHeight: 4, strideY: 4,
  });
  const { source, bytes } = input(8, 8);
  const sheet = decodePng(bytes);
  sheet.rgba.fill(0, 0, 8 * 4 * 4);
  writeFileSync(join(cwd, source), encodePng(sheet));
  const r = await run({ type: "on_ground", source, key: compareKey, frame: 0 });
  assert.match(r.content[0].text, /selected frame has no visible pixels/);
  assert.doesNotMatch(r.content[0].text, /PNG has no visible pixels|pixelate/);
});

test("compareKey returns one labeled pair at a common scale without saving the pair", async (t) => {
  const { run, input, compareKey, cwd, modPath } = setup(t);
  const { source, bytes } = input(52, 52);
  const out = modPath + "/copy.png";
  const result = await run({ source, compareKey, out });
  const image = view(result);
  assert.deepEqual([image.width, image.height], [528, 260]);
  assert.equal(px(image, 0, 0), 0x3f4197ff);
  assert.equal(px(image, 263, 2), 0);
  assert.equal(px(image, 527, 259), 0x7be7beff);
  assert.match(
    result.content[0].text,
    /Left: Comparison texture \(Images\/Inventory_Back\).*Right: your_mods\/Example\/draft.png.*Comparison size: 52 × 52 px.*Input size: 52 × 52 px.*5×.*Input pixel grid: Consistent 2 × 2/s,
  );
  assert.doesNotMatch(
    result.content[0].text,
    /Color changes|Changed pixels|Art Card/,
  );
  assert.deepEqual(readFileSync(join(cwd, out)), bytes);
  assert.deepEqual(readFileSync(join(cwd, source)), bytes);
});

test("different dimensions stay proportional, even for a local attachment without a project", async (t) => {
  const { run, input, cwd, compareKey } = setup(t);
  const { source } = input(22, 26, "attached image.png");
  const result = await run({ source: join(cwd, source), compareKey }, false);
  const im = view(result);
  assert.deepEqual([im.width, im.height], [378, 260]);
  assert.equal(px(im, 268, 64), 0);
  assert.equal(px(im, 268, 65), 0x7be7beff);
  assert.equal(px(im, 377, 194), 0x7be7beff);
  assert.equal(px(im, 377, 195), 0);
  assert.match(result.content[0].text, /52 × 52.*22 × 26.*5×/s);
});

test("long sheets share a bounded preview and keep the last row", async (t) => {
  const { run, input, compareKey } = setup(t, 200, 3200);
  const { source } = input(800, 400);
  const result = await run({ source, compareKey });
  const im = view(result);
  assert.equal(im.height, 2000);
  assert.equal(px(im, 0, 1999), 0x3f4197ff);
  assert.equal(px(im, im.width - 1, im.height / 2), 0x7be7beff);
  assert.match(result.content[0].text, /63%/);
});

test("a wide comparison stacks both complete textures, even at different sizes", async (t) => {
  const { run, input, compareKey } = setup(t, 2048, 40);
  for (const w of [2048, 1024]) {
    const { source } = input(w, 40);
    const result = await run({ source, compareKey });
    const im = view(result);
    assert.match(result.content[0].text, /Top: Comparison texture.*Bottom: .*98%/s);
    assert.doesNotMatch(result.content[0].text, /rearranged|Left:/);
    assert.deepEqual([im.width, im.height], [2000, 86]);
    assert.equal(px(im, 1999, 38), 0x3f4197ff);
    assert.equal(px(im, 1000, 42), 0);
    assert.equal(px(im, 1000, 85), 0x7be7beff);
    assert.equal(px(im, 0, 85), w === 2048 ? 0x7be7beff : 0);
  }
});

test("a complete extracted animation wraps in frame order and saves its original bytes", async (t) => {
  const { run, input, cwd, modPath } = setup(t);
  const source = ".preview/terraria-assets-v1/Guide_Default_Guide_12345678.png";
  const sheet = decodePng(input(40, 1456, source).bytes);
  for (let i = 0; i < 26; i++) {
    sheet.rgba.fill(Buffer.from([i, 25, 80, 255]), i * 56 * 160, (i + 1) * 56 * 160);
  }
  const bytes = encodePng(sheet);
  writeFileSync(join(cwd, source), bytes);
  const out = modPath + "/original.png";
  const r = await run({ source, out });
  const im = view(r);
  assert.match(r.content[0].text, /26 frames, \d+ per row.*rearranged.*original PNG for coordinates/s);
  assert.deepEqual(readFileSync(join(cwd, out)), bytes);
  const columns = r.details.wrap.columns;
  const scale = r.details.scale;
  for (let i = 0; i < 26; i++) {
    const x = (i % columns) * 40 * scale;
    const y = Math.floor(i / columns) * (56 * scale + 12);
    assert.equal(px(im, x, y) >>> 24, i);
    assert.equal(px(im, x + 40 * scale - 1, y + 56 * scale - 1) >>> 24, i);
  }
});

test("a comparison wraps entire work benches across the source row break", async (t) => {
  const { run, cwd, input, modPath } = setup(t);
  const key = "Images/Tiles_18";
  const source = modPath + "/pack/Content/" + key + ".png";
  const sheet = decodePng(input(2048, 40, source).bytes);
  sheet.rgba.fill(0);
  const cache = join(cwd, ".preview/terraria-assets-v1/bench_12345678.png");
  writeFileSync(join(cwd, "tools/find-game-asset-worker.ts"), `
    import { parentPort, workerData } from "node:worker_threads";
    import { join } from "node:path";
    parentPort.postMessage({item:{png:join(workerData.cwd,".preview/terraria-assets-v1/bench_12345678.png")}});
  `);
  for (const green of [10, 20]) {
    for (let i = 0; i < 65; i++) {
      const pos = (Math.floor(i / 56) * 20 * 2048 + i % 56 * 36) * 4;
      sheet.rgba.writeUInt32BE((i << 24) + (green << 16) + 255, pos);
      sheet.rgba.writeUInt32BE((i << 24) + (green << 16) + 255, pos + 4 * (15 * 2048 + 33));
    }
    writeFileSync(green === 10 ? cache : join(cwd, source), encodePng(sheet));
  }
  const r = await run({ source });
  const im = view(r);
  assert.match(r.content[0].text, /original above the replacement.*65 styles, 14 per row.*rearranged/s);
  assert.deepEqual([im.width, im.height], [1008, 468]);
  for (let i = 0; i < 65; i++) {
    for (let side = 0; side < 2; side++) {
      const x = i % 14 * 72, y = Math.floor(i / 14) * 96 + side * 44;
      const color = (i << 24) + ((side + 1) * 10 << 16) + 255;
      assert.equal(px(im, x, y), color);
      assert.equal(px(im, x + 67, y + 31), color);
    }
  }
  sheet.rgba.writeUInt32BE(0xffffffff, 2047 * 4);
  writeFileSync(join(cwd, source), encodePng(sheet));
  const extra = await run({ source });
  assert.match(extra.content[0].text, /Top: Comparison/);
  assert.doesNotMatch(extra.content[0].text, /rearranged/);
});

test("a chair style retains both directions, including after the sheet switches columns", async (t) => {
  const { run, cwd, input } = setup(t);
  const source = ".preview/terraria-assets-v1/Tiles_15_Chair_12345678.png";
  const sheet = decodePng(input(72, 2038, source).bytes);
  sheet.rgba.fill(0);
  for (let i = 0; i < 68; i++) {
    const x = Math.floor(i / 51) * 36, y = (i % 51) * 40;
    const start = (y * 72 + x) * 4;
    sheet.rgba.writeUInt32BE((i << 24) + 255, start);
    sheet.rgba.writeUInt32BE((i << 24) + 511, start + (35 * 72 + 33) * 4);
  }
  writeFileSync(join(cwd, source), encodePng(sheet));
  const r = await run({ source }, false);
  const im = view(r);
  const { scale, wrap } = r.details;
  assert.equal(wrap.count, 68);
  for (let i = 0; i < 68; i++) {
    const x = (i % wrap.columns) * 36 * scale;
    const y = Math.floor(i / wrap.columns) * (40 * scale + 12);
    assert.equal(px(im, x, y), (i << 24) + 255);
    assert.equal(px(im, x + 33 * scale, y + 35 * scale), (i << 24) + 511);
  }
});

test("no comparison or missing comparison leaves the input preview usable", async (t) => {
  const { run, tool, input, compareKey } = setup(t);
  const { source } = input(52, 52);
  const plain = await run({ source });
  assert.equal(view(plain).width, 260);
  const unavailable = await run({ source, compareKey: "Images/Missing" });
  assert.deepEqual(unavailable.content[1], plain.content[1]);
  assert.match(
    unavailable.content[0].text,
    /^PASS.*NOTE: .*unavailable.*input PNG only/s,
  );
  assert.match(plain.content[0].text, /Input size: 52 × 52 px/);
  assert.doesNotMatch(plain.content[0].text, /Left:|NOTE:/);
  assert.ok((tool.parameters.properties ?? tool.parameters).compareKey);
  await assert.rejects(run({ source, compareKey }, true, AbortSignal.abort()), {
    name: "AbortError",
  });
});

test("a Resource Pack path supplies the key unless compareKey is explicit", async (t) => {
  const { run, input, modPath, compareKey } = setup(t);
  const { source } = input(
    52,
    52,
    modPath + "/pack/Content/Images/Inventory_Back.png",
  );
  const auto = await run({ source });
  assert.equal(view(auto).width, 528);
  assert.deepEqual((await run({ source, compareKey })).content, auto.content);
  const override = await run({ source, compareKey: "Images/Missing" });
  assert.equal(view(override).width, 260);
  assert.match(override.content[0].text, /NOTE:/);
});
