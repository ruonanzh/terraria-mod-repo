import assert from "node:assert/strict";
import test from "node:test";
import {
  mkdtempSync,
  mkdirSync,
  readdirSync,
  rmSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encodePng, decodePng } from "../.pi/lib/art-png.ts";

async function fixture(t, toolName = "preview") {
  const cwd = mkdtempSync(join(tmpdir(), "image-preview-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const mod = "your_mods/Star";
  const file = (name) => mod + "/.preview/" + name;
  mkdirSync(join(cwd, mod, ".preview"), { recursive: true });
  const reference = file("ref.png");
  const png = (width, height) =>
    encodePng({
      width,
      height,
      rgba: Buffer.alloc(width * height * 4, Buffer.from([32, 64, 128, 255])),
    });
  writeFileSync(join(cwd, reference), png(16, 16));
  const ctx = {
    cwd,
    hasUI: true,
    ui: { confirm: t.mock.fn(async () => true) },
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: mod } },
      ],
    },
  };
  const { default: register } = await import(
    "../.pi/extensions/" + toolName + "-2d-asset.ts"
  );
  let tool;
  register({
    registerTool(value) {
      tool = value;
    },
  });
  assert.equal(tool.name, toolName + "_2d_asset");
  const inspect = (params) =>
    tool.execute("test", params, undefined, undefined, ctx);
  const bytes = (path) => readFileSync(join(cwd, path));
  return { cwd, ctx, file, reference, inspect, png, bytes };
}

test("recolor reads a batch PNG by workspace path without a project copy", async (t) => {
  const { cwd, png, inspect, bytes } = await fixture(t, "process");
  const source = ".preview/terraria-assets-v1/Inventory_Back_93d43559.png";
  mkdirSync(join(cwd, ".preview/terraria-assets-v1"), { recursive: true });
  const original = png(52, 52);
  writeFileSync(join(cwd, source), original);
  const out = "your_mods/Star/pack/Content/Images/Inventory_Back.png";
  const r = await inspect({
    action: "recolor",
    source,
    out,
    mode: "hue",
    targetColor: "#55CC96",
  });
  assert.equal(r.details.path, out);
  assert.deepEqual(bytes(source), original);
  assert.notDeepEqual(decodePng(bytes(out)).rgba, decodePng(original).rgba);
});

test("image preview checks the original grid and returns one inline PNG without writing files", async (t) => {
  const { cwd, ctx, reference, bytes, inspect } = await fixture(t);
  const input = decodePng(bytes(reference));
  input.rgba[0] = 231;
  const png = encodePng(input);
  writeFileSync(join(cwd, reference), png);
  const before = readdirSync(cwd, { recursive: true });
  const { content, details } = await inspect({
    type: "image",
    source: reference,
  });
  assert.deepEqual(
    content.map((c) => c.type),
    ["text", "image"],
  );
  assert.match(
    content[0].text,
    /16 × 16.*16×.*WARN:.*inconsistent 2 × 2 pixel grid/s,
  );
  assert.doesNotMatch(content[0].text, /Art Card|modpage|pixelate/);
  assert.equal(details.card, undefined);
  assert.equal(details.imagePreview, undefined);
  const result = decodePng(Buffer.from(content[1].data, "base64"));
  assert.deepEqual([result.width, result.height], [256, 256]);
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++)
      assert.equal(
        result.rgba.readUInt32BE((y * 256 + x) * 4),
        input.rgba.readUInt32BE(((y >> 4) * 16 + (x >> 4)) * 4),
      );
  assert.deepEqual(readdirSync(cwd, { recursive: true }), before);
  assert.deepEqual(bytes(reference), png);
  assert.equal(ctx.ui.confirm.mock.callCount(), 0);
  await assert.rejects(
    inspect({ type: "image", source: "your_mods/Other/file.png" }),
    /INVALID_PATH/,
  );
});

test("image preview keeps complete extracted sheets, including gaps and the last row", async (t) => {
  const { cwd, ctx, inspect, png } = await fixture(t);
  const dir = join(cwd, ".preview/terraria-assets-v1");
  mkdirSync(dir, { recursive: true });
  ctx.sessionManager.getEntries = () => [];
  for (const [w, h, pw, ph, zoom] of [
    [40, 1120, 40, 1120, "1"],
    [360, 224, 720, 448, "2"],
    [48, 32, 384, 256, "8"],
    [22, 26, 264, 312, "12"],
    [112, 100, 336, 300, "3"],
    [256, 512, 256, 512, "1"],
    [32, 640, 64, 1280, "2"],
    [200, 3200, 100, 1600, "50%"],
    [400, 60, 1600, 240, "4"],
    [402, 60, 1206, 180, "3"],
    [1600, 80, 1600, 80, "1"],
    [2000, 100, 1600, 80, "80%"],
  ]) {
    const source = join(dir, "Sheet_01234567.png");
    const sheet = decodePng(png(w, h));
    sheet.rgba.fill(0, w * 4 * 20, w * 4 * 22);
    sheet.rgba.fill(255, w * 4 * (h - 2));
    const data = encodePng(sheet);
    writeFileSync(source, data);
    const r = await inspect({
      type: "image",
      source: ".preview/terraria-assets-v1/Sheet_01234567.png",
    });
    assert.match(r.content[0].text, /PASS.*Consistent 2 × 2/s);
    const view = decodePng(Buffer.from(r.content[1].data, "base64"));
    assert.deepEqual([view.width, view.height], [pw, ph]);
    assert.equal(r.details.scale, Math.max(pw, ph) / Math.max(w, h));
    assert.ok(
      r.content[0].text.includes(zoom.endsWith("%") ? zoom : zoom + "×"),
    );
    assert.ok(r.content[0].text.includes(pw + " × " + ph + " px"));
    assert.equal(view.rgba[0], 32);
    assert.equal(view.rgba[pw * 4 * Math.ceil((20 * ph) / h) + 3], 0);
    assert.equal(view.rgba.at(-4), 255);
    assert.deepEqual(readFileSync(source), data);
  }
});

test("a source grid defect stays visible in the report even when scaling hides it", async (t) => {
  const { cwd, reference, inspect, png } = await fixture(t);
  const original = decodePng(png(3200, 4));
  original.rgba[4] = 99;
  writeFileSync(join(cwd, reference), encodePng(original));
  const r = await inspect({ type: "image", source: reference });
  assert.match(r.content[0].text, /50%.*WARN:.*inconsistent 2 × 2 pixel grid/s);
  const image = decodePng(Buffer.from(r.content[1].data, "base64"));
  assert.equal(image.width, 1600);
  assert.equal(image.rgba.includes(99), false);
});

test("image preview handles blank layers, edits in place, and invalid inputs without creating output", async (t) => {
  const { cwd, reference, inspect, bytes, png, file } = await fixture(t);
  const check = (source = reference) => inspect({ type: "image", source });
  const before = readdirSync(cwd, { recursive: true });
  const clear = encodePng({
    width: 40,
    height: 56,
    rgba: Buffer.alloc(40 * 56 * 4),
  });
  writeFileSync(join(cwd, reference), clear);
  const empty = await check();
  assert.match(empty.content[0].text, /no visible pixels/i);
  assert.equal(empty.content[1].type, "image");
  writeFileSync(join(cwd, reference), png(16, 16));
  const update = await check();
  assert.notEqual(empty.content[1].data, update.content[1].data);
  assert.deepEqual((await check()).content, update.content);
  await assert.rejects(check({ head: reference }), /INVALID_PATH/);
  await assert.rejects(check(file("ref.jpg")), /INVALID_PATH/);
  const missing = await check(file("missing.png"));
  assert.equal(missing.details.ok, false);
  assert.equal(missing.content.length, 1);
  writeFileSync(join(cwd, reference), "not a PNG");
  await assert.rejects(check(), /PNG/);
  assert.equal(bytes(reference).toString(), "not a PNG");
  assert.deepEqual(readdirSync(cwd, { recursive: true }), before);
});

test("image preview reads a local attachment before binding and saves original bytes after binding", async (t) => {
  const { cwd, ctx, inspect, file, bytes, png } = await fixture(t);
  const temp = mkdtempSync(join(tmpdir(), "player images "));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const source = join(temp, "my fox.png"),
    out = file("player_fox.png");
  const data = png(72, 2548);
  writeFileSync(source, data);
  const entries = ctx.sessionManager.getEntries;
  ctx.sessionManager.getEntries = () => [];
  const before = readdirSync(cwd, { recursive: true });
  const local = join(cwd, "player.png");
  writeFileSync(local, data);
  const view = await inspect({ type: "image", source });
  assert.deepEqual(
    (await inspect({ type: "image", source: local })).content[1],
    view.content[1],
  );
  rmSync(local);
  assert.equal(view.details.path, source);
  assert.match(view.content[0].text, /72 × 2548.*63%.*45 × 1600/s);
  assert.doesNotMatch(view.content[0].text, /Saved original|Art Card/);
  assert.equal(
    (await inspect({ type: "image", source, out })).details.code,
    "NO_BOUND_MOD",
  );
  assert.deepEqual(readdirSync(cwd, { recursive: true }), before);
  ctx.sessionManager.getEntries = entries;
  const saved = await inspect({ type: "image", source, out });
  assert.equal(saved.details.path, out);
  assert.ok(saved.content[0].text.includes("Image: " + source));
  assert.ok(saved.content[0].text.includes("Saved original PNG: " + out));
  assert.deepEqual(saved.content[1], view.content[1]);
  assert.deepEqual(bytes(out), data);
  assert.deepEqual(readFileSync(source), data);
  assert.equal(readdirSync(cwd, { recursive: true }).length, before.length + 1);
  rmSync(source);
  assert.deepEqual(
    (await inspect({ type: "image", source: out })).content[1],
    view.content[1],
  );
});

test("image out preserves existing files and stays in the bound project", async (t) => {
  const { cwd, inspect, file, bytes, reference, png } = await fixture(t);
  const out = file("taken.png");
  writeFileSync(join(cwd, out), "existing");
  const r = await inspect({ type: "image", source: reference, out });
  assert.match(r.details.path, /taken_[\da-f-]+\.png$/);
  assert.ok(
    r.content[0].text.includes("Saved original PNG: " + r.details.path),
  );
  assert.ok(
    r.content[0].text.includes(
      "NOTE: OUTPUT_CONFLICT. Renamed to " + r.details.path,
    ),
  );
  assert.equal(bytes(out).toString(), "existing");
  assert.deepEqual(bytes(r.details.path), bytes(reference));
  for (const bad of [
    join(cwd, "other.png"),
    "your_mods/Other/test.png",
    file("../bad.png"),
    file("bad.jpg"),
  ])
    await assert.rejects(
      inspect({ type: "image", source: reference, out: bad }),
      /INVALID_PATH/,
    );
  await assert.rejects(
    inspect({ type: "item", source: reference, out }),
    /INVALID/,
  );
  const bad = file("broken.png");
  writeFileSync(join(cwd, bad), "broken");
  await assert.rejects(
    inspect({ type: "image", source: bad, out: file("unused.png") }),
    /PNG/,
  );
  assert.ok(!readdirSync(join(cwd, file(""))).includes("unused.png"));
  assert.deepEqual(bytes(reference), png(16, 16));
});

test("a workspace alias resolves extracted PNGs without allowing linked output directories", async (t) => {
  const { cwd, ctx, file, inspect, png } = await fixture(t);
  const parent = mkdtempSync(join(tmpdir(), "image-alias-"));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const source = ".preview/terraria-assets-v1/Item_2_01234567.png";
  mkdirSync(join(cwd, ".preview/terraria-assets-v1"), { recursive: true });
  writeFileSync(join(cwd, source), png(20, 20));
  const alias = join(parent, "workspace");
  symlinkSync(cwd, alias, "junction");
  ctx.cwd = alias;
  const absolute = join(alias, source);
  const preview = await inspect({ type: "image", source: absolute });
  assert.equal(preview.details.path, source);
  assert.deepEqual(
    preview.content,
    (await inspect({ type: "image", source })).content,
  );
  const outside = join(parent, "outside");
  mkdirSync(outside);
  symlinkSync(outside, join(cwd, file("linked")), "junction");
  await assert.rejects(
    inspect({ type: "image", source, out: file("linked/escape.png") }),
    /LINK/,
  );
  assert.deepEqual(readdirSync(outside), []);
});
