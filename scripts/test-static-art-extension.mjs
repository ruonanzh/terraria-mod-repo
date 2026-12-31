import test from "node:test";
import assert from "node:assert/strict";
import { normalizeItemParams } from "../.pi/lib/art-item-preview.ts";
import { runArtSheet } from "../.pi/lib/art-sheet.ts";
import { runStaticArtTool } from "../.pi/lib/static-art-tool.ts";
import { markdownPath } from "../.pi/lib/asset-worker.ts";
import {
  existsSync,
  readdirSync,
  readFileSync,
  mkdtempSync,
  writeFileSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { decodePng, encodePng } from "../.pi/lib/art-png.ts";
import { fileURLToPath } from "node:url";

test("desktop TypeBox keeps processing and preview parameters separate", async (t) => {
  const deps = new URL("../../pi-desktop/node_modules/", import.meta.url);
  const loader = new URL("jiti/lib/jiti.mjs", deps);
  if (!existsSync(loader))
    return t.skip("Install sibling pi-desktop dependencies.");
  const { createJiti } = await import(loader.href);
  const jiti = createJiti(import.meta.url, {
    moduleCache: false,
    tryNative: false,
    alias: { typebox: fileURLToPath(new URL("typebox/build/index.mjs", deps)) },
  });
  const schemas = {};
  for (const name of ["process", "preview"]) {
    const extension = await jiti.import(
      "../.pi/extensions/" + name + "-2d-asset.ts",
    );
    extension.default({
      registerTool(tool) {
        schemas[name] = tool.parameters;
      },
    });
  }
  const local = schemas.process.properties;
  assert.deepEqual(schemas.process.required, ["action", "source", "out"]);
  assert.deepEqual(schemas.preview.required, ["type", "source"]);
  assert.equal(schemas.preview.properties.actions.additionalProperties.items.minimum, 0);
  assert.deepEqual(Object.keys(local), [
    "action",
    "key",
    "outline",
    "source",
    "out",
    "crop",
    "mask",
    "mode",
    "map",
    "targetColor",
    "gradient",
    "animation",
    "frames",
    "duration",
    "strength",
  ]);
  assert.equal(local.frames.maximum, 64);
  assert.equal(local.crop.minItems, 4);
  assert.match(local.out.description, /UUID/);
  assert.equal(local.map.additionalProperties.pattern, "^#[0-9A-Fa-f]{6}$");
  assert.equal(schemas.preview.properties.action, undefined);
  assert.deepEqual(local.action.anyOf.map((a) => a.const), ["recolor", "pixelate", "outline", "animate"]);
});
test("a regular sheet needs only row and column counts, and a frame needs only a crop", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "frame-crop-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/Frames";
  mkdirSync(join(cwd, modDir), { recursive: true });
  const reference = modDir + "/sheet.png";
  const rgba = Buffer.alloc(22 * 208 * 4, 255);
  const frame = rgba.subarray(22 * 26 * 4, 22 * 52 * 4);
  frame.fill(Buffer.from([10, 20, 30, 128]));
  writeFileSync(
    join(cwd, reference),
    encodePng({ width: 22, height: 208, rgba }),
  );
  const ctx = {
    cwd,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: modDir } },
      ],
    },
  };
  const call = async (params) => {
    const p = normalizeItemParams({ modDir, reference, type: "item", ...params });
    return p.sheet ? runArtSheet(p, ctx) : runStaticArtTool(p, ctx);
  };
  const crop = [0, 26, 22, 26];
  const read = (file) => decodePng(readFileSync(join(cwd, file)));
  const cut = await call({
    action: "process",
    crop,
    out: modDir + "/frame.png",
  });
  assert.deepEqual(cut.check.actual, [22, 26]);
  assert.deepEqual(read(cut.path).rgba, frame);
  const fitted = await call({
    action: "process",
    source: reference,
    reference: cut.path,
    crop,
    block: 1,
  });
  assert.deepEqual(fitted.check.actual, [22, 26]);
  const painted = await call({
    action: "recolor",
    crop,
    mode: "map",
    map: { "#0A141E": "#334455" },
  });
  assert.deepEqual(read(painted.reference).rgba, frame);
  assert.deepEqual(
    read(painted.path).rgba,
    Buffer.alloc(frame.length, Buffer.from([51, 68, 85, 128])),
  );
  const mask = modDir + "/mask.png";
  const selection = Buffer.alloc(rgba.length);
  selection[22 * 26 * 4 + 3] = 255;
  writeFileSync(
    join(cwd, mask),
    encodePng({ width: 22, height: 208, rgba: selection }),
  );
  const masked = await call({
    action: "recolor",
    crop,
    mask,
    mode: "map",
    map: { "#0A141E": "#334455" },
  });
  const expected = Buffer.from(frame);
  expected.write("334455", "hex");
  assert.deepEqual(read(masked.path).rgba, expected);
  assert.deepEqual(read(reference).rgba, rgba);
  await assert.rejects(
    call({ action: "process", crop: [0, 183, 22, 26] }),
    /INVALID_CROP/,
  );
  const grid = {
    action: "refs",
    type: "item_sheet",
    sheet: { rows: 8, columns: 1 },
  };
  const result = await call(grid);
  const report = JSON.parse(readFileSync(join(cwd, result.report), "utf8"));
  assert.deepEqual(report.table.cells[1], crop);
  await assert.rejects(
    call({ ...grid, sheet: { rows: 7, columns: 1 } }),
    /INVALID_LAYOUT/,
  );
});

test("local previews preserve paths and distinguish static checks from item cards", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "terraria-extension-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/A (#%)";
  mkdirSync(join(cwd, modDir), { recursive: true });
  const reference = modDir + "/ref.png";
  writeFileSync(
    join(cwd, reference),
    encodePng({ width: 4, height: 4, rgba: Buffer.alloc(64, 255) }),
  );
  const ctx = {
    cwd,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: modDir } },
      ],
    },
  };
  const result = await runStaticArtTool({ action: "process", type: "static", modDir, reference }, ctx);
  assert.equal(result.ok, true);
  const mixed = modDir + "/mixed.png";
  const rgba = Buffer.alloc(64, 255);
  rgba[0] = 0;
  writeFileSync(join(cwd, mixed), encodePng({ width: 4, height: 4, rgba }));
  const call = async (p) => runStaticArtTool(
    normalizeItemParams({ modDir, reference: mixed, type: "static", ...p }), ctx,
  );
  assert.ok((await call({ action: "process", recolor: { "#ffffff": "#889900" } })).warning);
  assert.equal((await call({ action: "refs" })).grid.uncertain, true);
  const hue = { action: "recolor", mode: "hue", targetColor: "#ff0000" };
  const slot = {
    action: "recolor",
    reference,
    mode: "map",
    map: { "#ffffff": "#7BE7BE" },
    out: modDir + "/.preview/mint_mid.png",
  };
  const original = await call(slot);
  const revision = await call({ ...slot, map: { "#ffffff": "#6FE3B8" } });
  assert.equal(original.path, slot.out);
  assert.match(revision.path, /mint_mid_[0-9a-f-]{36}\.png$/);
  assert.notDeepEqual(
    readFileSync(join(cwd, slot.out)),
    readFileSync(join(cwd, revision.path)),
  );
  const card = (result) => readFileSync(join(cwd, result.card), "utf8");
  await assert.rejects(
    call({ action: "process", type: "item_sheet", itemPreview: {} }),
    /INVALID_ITEM_PREVIEW/,
  );
  const small = modDir + "/small.png";
  writeFileSync(
    join(cwd, small),
    encodePng({ width: 2, height: 2, rgba: Buffer.alloc(16, 255) }),
  );
  const mismatch = await call({
    action: "check",
    source: small,
    itemPreview: { held: true, grip: [3, 3] },
  });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.check.dimensions, false);
  assert.ok(existsSync(join(cwd, mismatch.comparison)));
  assert.doesNotMatch(card(mismatch), /Game textures unavailable|Item preview/);
  function assertStaticPreview(details) {
    assert.ok(!Object.hasOwn(details, "card"));
    assert.ok(!Object.hasOwn(details, "comparison"));
    const preview = join(cwd, details.preview);
    const files = ["original.png", "preview.png"];
    if (dirname(details.path) === dirname(details.preview))
      files.push("result.png");
    assert.deepEqual(readdirSync(dirname(preview)).sort(), files);
  }
  assertStaticPreview(result);
  assertStaticPreview(original);
  assertStaticPreview(revision);
  assertStaticPreview(await call({ action: "check", source: small }));
  assert.equal((await call({ type: "item", action: "refs" })).card, undefined);
  for (const options of [hue, { action: "check", source: mixed }]) {
    const automatic = await call({ ...options, type: "item" });
    assert.match(card(automatic), /Game textures unavailable/);
  }
  for (const options of [
    hue,
    { action: "process" },
    { action: "check", source: mixed },
  ]) {
    const item = await call({
      ...options,
      itemPreview: { held: true, grip: [1, 2] },
    });
    assert.match(card(item), /Game textures unavailable/);
  }
  for (const itemPreview of [
    { held: 1 },
    { grip: [1, 4] },
    { grip: [1] },
    null,
  ])
    await assert.rejects(call({ ...hue, itemPreview }), /INVALID_ITEM_PREVIEW/);
  for (const options of [
    hue,
    { action: "recolor", mode: "gradient", gradient: ["#000000", "#ff0000"] },
  ]) {
    const painted = await call(options);
    assert.equal(painted.ok, true);
    assertStaticPreview(painted);
  }
  for (const extra of [
    { source: mixed },
    { video: "submit" },
    { sheet: {} },
    { prompt: "art" },
    { palette: ["#000000"] },
    { recolor: {} },
    { action: "generate" },
    { action: "process" },
    { action: "assemble" },
  ])
    await assert.rejects(call({ ...hue, ...extra }), /INVALID_RECOLOR/);
  const narrow = modDir + "/narrow.png";
  writeFileSync(
    join(cwd, narrow),
    encodePng({ width: 2, height: 5000, rgba: Buffer.alloc(40000, 255) }),
  );
  const refs = await call({ action: "refs", reference: narrow });
  assert.equal(refs.grid.height, 5000);
  await assert.rejects(
    call({ action: "refs", reference: "your_mods/B/other.png" }),
    /INVALID_PATH/,
  );
  const assembled = await runArtSheet(
    {
      action: "assemble",
      type: "npc",
      modDir,
      reference,
      source: reference,
      sheet: {
        template: "custom",
        columns: 1,
        rows: 2,
        step: [4, 2],
        states: [{ name: "walk", frames: [0, 1], fps: 5 }],
        layers: [{ frame: 0 }],
      },
    },
    ctx,
  );
  assert.ok(existsSync(join(cwd, assembled.states[0].animated)));
  assert.ok(existsSync(join(cwd, assembled.wear)));
  assert.match(markdownPath(assembled.card), /your_mods\/A%20%28%23%25%29/);
});
