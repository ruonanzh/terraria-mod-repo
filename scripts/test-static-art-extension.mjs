import test from "node:test";
import assert from "node:assert/strict";
import register from "../.pi/extensions/generate-2d-asset.ts";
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
import {
  arkPngResponse,
  useArkImageCredential,
} from "./fixtures/ark-image.mjs";
import { fileURLToPath } from "node:url";

function assertDelivery({ content, details }) {
  const text = content[0].text;
  assert.equal(text.match(/Send the item card link/g)?.length, 1);
  assert.match(
    text,
    /Send the item card link.*\n\[Review and annotate\]\(your_mods\/.*\.html\)\n!\[Texture comparison\]\(your_mods\/.*\.png\)/,
  );
  assert.equal(
    text.split("\n")[0].split(" ").slice(1).join(" "),
    JSON.stringify(details),
  );
}

test("static schema identifies required inputs with desktop TypeBox", async (t) => {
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
  const extension = await jiti.import("../.pi/extensions/generate-2d-asset.ts");
  let fields;
  let description;
  extension.default({
    registerTool(tool) {
      description = tool.description;
      assert.match(tool.promptSnippet, /edit.*recolor.*preview.*sprite sheets/);
      const guidance = tool.promptGuidelines.join("\n");
      assert.match(guidance, /existing game textures and UI artwork/);
      assert.match(guidance, /recolor for color changes to existing PNGs/);
      assert.match(guidance, /check for finished images.*edited with scripts/);
      assert.match(guidance, /2d-art.*item_sheet.*2d-item/);
      assert.match(guidance, /player requests new artwork.*confirmation for paid generation/);
      fields = tool.parameters.properties;
    },
  });
  for (const key of [
    "source",
    "reference",
    "name",
    "geometry",
    "crop",
    "block",
    "palette",
    "mask",
    "canvas",
  ])
    assert.ok(fields[key].description, key);
  assert.match(fields.source.description, /raw/);
  assert.match(fields.out.description, /appends a UUID/);
  for (const key of ["action", "type"]) {
    const field = fields[key];
    for (const option of field.anyOf) {
      assert.match(field.description, new RegExp("\\b" + option.const + "\\b"));
    }
  }
  assert.match(fields.type.description, /static for general PNG artwork.*UI textures/);
  assert.match(
    fields.type.description,
    /food for one PNG with inventory, held and plated food sprites/,
  );
  for (const type of ["item", "food"])
    assert.ok(fields.type.anyOf.some((entry) => entry.const === type));
  assert.ok(!fields.sheet.required?.includes("template"));
  assert.match(fields.itemPreview.description, /automatic/);
  assert.equal(fields.itemPreview.properties.held.type, "boolean");
  assert.equal(fields.itemPreview.properties.grip.minItems, 2);
  assert.equal(fields.itemPreview.properties.grip.maxItems, 2);
  assert.match(fields.mode.description, /Required for action=recolor/);
  assert.match(fields.mode.description, /map.*exact colors.*hue.*lightness.*gradient.*mask/);
  assert.match(fields.map.description, /Required for mode=map/);
  assert.match(
    fields.targetColor.description,
    /Required for mode=hue.*non-gray/,
  );
  assert.match(fields.gradient.description, /Required for mode=gradient/);
  assert.match(fields.recolor.description, /action=process only/);
  assert.match(
    fields.canvas.description,
    /action=refs without a sheet.*action=generate for a static image/,
  );
  assert.match(description, /Recolor existing images offline/);
  assert.match(description, /finished PNGs and previews/);
  assert.match(description, /Paid generation requires separate confirmation/);
  assert.match(fields.palette.description, /action=generate for static images/);
  assert.match(fields.name.description, /action=process for static images/);
  assert.match(
    fields.mask.description,
    /static images.*nonzero mask alpha selects cells.*action=generate or action=process.*recolor, nonzero alpha selects pixels/,
  );
});
test("a regular sheet needs only row and column counts, and a frame needs only a crop", async (t) => {
  let tool;
  register({ registerTool(value) { tool = value; } });
  const cwd = mkdtempSync(join(tmpdir(), "frame-crop-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/Frames";
  mkdirSync(join(cwd, modDir), { recursive: true });
  const reference = modDir + "/sheet.png";
  const rgba = Buffer.alloc(22 * 208 * 4, 255);
  const frame = rgba.subarray(22 * 26 * 4, 22 * 52 * 4);
  frame.fill(Buffer.from([10, 20, 30, 128]));
  writeFileSync(join(cwd, reference), encodePng({ width: 22, height: 208, rgba }));
  const ctx = {
    cwd,
    sessionManager: { getEntries: () => [
      { type: "custom", customType: "mod", data: { modPath: modDir } },
    ] },
  };
  const call = async (params) => (await tool.execute(
    "frame", { modDir, reference, type: "item", ...params }, undefined, undefined, ctx,
  )).details;
  const crop = [0, 26, 22, 26];
  const read = (file) => decodePng(readFileSync(join(cwd, file)));
  const cut = await call({ action: "process", crop, out: modDir + "/frame.png" });
  assert.deepEqual(cut.check.actual, [22, 26]);
  assert.deepEqual(read(cut.path).rgba, frame);
  const fitted = await call({ action: "process", source: reference, reference: cut.path, crop, block: 1 });
  assert.deepEqual(fitted.check.actual, [22, 26]);
  const painted = await call({
    action: "recolor", crop, mode: "map", map: { "#0A141E": "#334455" },
  });
  assert.deepEqual(read(painted.reference).rgba, frame);
  assert.deepEqual(read(painted.path).rgba, Buffer.alloc(frame.length, Buffer.from([51, 68, 85, 128])));
  const mask = modDir + "/mask.png";
  const selection = Buffer.alloc(rgba.length);
  selection[22 * 26 * 4 + 3] = 255;
  writeFileSync(join(cwd, mask), encodePng({ width: 22, height: 208, rgba: selection }));
  const masked = await call({
    action: "recolor", crop, mask, mode: "map", map: { "#0A141E": "#334455" },
  });
  const expected = Buffer.from(frame);
  expected.write("334455", "hex");
  assert.deepEqual(read(masked.path).rgba, expected);
  assert.deepEqual(read(reference).rgba, rgba);
  await assert.rejects(call({ action: "process", crop: [0, 183, 22, 26] }), /INVALID_CROP/);
  const grid = { action: "refs", type: "item_sheet", sheet: { rows: 8, columns: 1 } };
  const result = await call(grid);
  const report = JSON.parse(readFileSync(join(cwd, result.report), "utf8"));
  assert.deepEqual(report.table.cells[1], crop);
  await assert.rejects(call({ ...grid, sheet: { rows: 7, columns: 1 } }), /INVALID_LAYOUT/);
});

test("registered offline processing delivers inline PNG and encoded relative links", async (t) => {
  let tool;
  register({
    registerTool(value) {
      tool = value;
    },
    getSettings() {
      throw Error("offline");
    },
  });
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
  const result = await tool.execute(
    "id",
    { action: "process", type: "static", modDir, reference },
    undefined,
    undefined,
    ctx,
  );
  assert.equal(result.details.ok, true);
  const mixed = modDir + "/mixed.png";
  const rgba = Buffer.alloc(64, 255);
  rgba[0] = 0;
  writeFileSync(join(cwd, mixed), encodePng({ width: 4, height: 4, rgba }));
  const call = (p) =>
    tool.execute(
      "mixed",
      { modDir, reference: mixed, type: "static", ...p },
      undefined,
      undefined,
      ctx,
    );
  assert.match(
    (await call({ action: "process", recolor: { "#ffffff": "#889900" } }))
      .content[0].text,
    /^WARN/,
  );
  assert.equal((await call({ action: "refs" })).details.geometry, undefined);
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
  assert.equal(original.details.path, slot.out);
  assert.doesNotMatch(original.content[0].text, /OUTPUT_CONFLICT/);
  assert.match(revision.content[0].text, /^PASS /);
  assert.match(revision.details.path, /mint_mid_[0-9a-f-]{36}\.png$/);
  assert.ok(revision.content[0].text.includes(
    "NOTE: OUTPUT_CONFLICT. Renamed to " + revision.details.path + ".",
  ));
  assert.notDeepEqual(
    readFileSync(join(cwd, slot.out)),
    readFileSync(join(cwd, revision.details.path)),
  );
  const card = ({ details }) => readFileSync(join(cwd, details.card), "utf8");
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
  assert.equal(mismatch.details.ok, false);
  assert.equal(mismatch.details.check.dimensions, false);
  assert.ok(existsSync(join(cwd, mismatch.details.comparison)));
  assert.doesNotMatch(card(mismatch), /Game textures unavailable|Item preview/);
  function assertStaticPreview({ details, content }) {
    assert.ok(!Object.hasOwn(details, "card"));
    assert.ok(!Object.hasOwn(details, "comparison"));
    assert.doesNotMatch(content[0].text, /Review and annotate|comparison\.png|design-card/);
    const preview = join(cwd, details.preview);
    assert.equal(content[1].data, readFileSync(preview).toString("base64"));
    const files = ["original.png", "preview.png"];
    if (dirname(details.path) === dirname(details.preview)) files.push("result.png");
    assert.deepEqual(readdirSync(dirname(preview)).sort(), files);
  }
  assertStaticPreview(result);
  assertStaticPreview(original);
  assertStaticPreview(revision);
  assertStaticPreview(await call({ action: "check", source: small }));
  assertDelivery(mismatch);
  const itemRefs = await call({ type: "item", action: "refs" });
  assert.equal(itemRefs.details.card, undefined);
  assert.doesNotMatch(itemRefs.content[0].text, /Send the item card/);
  assert.doesNotMatch(result.content[0].text, /Send the item card/);
  for (const options of [hue, { action: "check", source: mixed }]) {
    const automatic = await call({ ...options, type: "item" });
    assert.match(card(automatic), /Game textures unavailable/);
    assertDelivery(automatic);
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
    assertDelivery(item);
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
    assert.equal(painted.details.ok, true);
    assertStaticPreview(painted);
    assert.equal(painted.content[1].mimeType, "image/png");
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
  assert.equal(
    (await call({ action: "generate", name: "unsafe" })).details.code,
    "VERIFY_GRID",
  );
  assert.equal(
    (await call({ action: "generate", video: "submit", name: "unsafe" }))
      .details.code,
    "VERIFY_GRID",
  );
  const narrow = modDir + "/narrow.png";
  writeFileSync(
    join(cwd, narrow),
    encodePng({ width: 2, height: 5000, rgba: Buffer.alloc(40000, 255) }),
  );
  const refs = await call({ action: "refs", reference: narrow });
  assert.equal(refs.details.grid.height, 5000);
  assert.equal(refs.details.geometry, undefined);
  await assert.rejects(
    call({ action: "refs", reference: "your_mods/B/other.png" }),
    /INVALID_PATH/,
  );
  const assembled = await tool.execute(
    "sheet",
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
    undefined,
    undefined,
    ctx,
  );
  assert.match(assembled.content[0].text, /State 1 animation/);
  assert.match(assembled.content[0].text, /Try-on overlay/);
  assert.match(assembled.content[0].text, /Open texture comparison/);
  assert.equal(result.content[1].mimeType, "image/png");
  assert.match(result.content[0].text, /!\[.*\]\(your_mods\/A%20%28%23%25%29/);
  assert.match(
    result.content[0].text,
    /\[Open texture comparison\]\(your_mods\//,
  );
});

test("static generate delivers checked art and recovers offline from a mismatched canvas", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "generated-art-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  useArkImageCredential(t, cwd);
  const modDir = "your_mods/test";
  mkdirSync(join(cwd, modDir), { recursive: true });
  const reference = modDir + "/slot.png";
  const png = (width, height) =>
    encodePng({ width, height, rgba: Buffer.alloc(width * height * 4, 255) });
  writeFileSync(join(cwd, reference), png(52, 52));
  let tool;
  register({
    registerTool(value) {
      tool = value;
    },
    getSettings: () => ({}),
  });
  const ctx = {
    cwd,
    hasUI: true,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: modDir } },
      ],
    },
    ui: { confirm: async () => true },
  };
  const call = (params) =>
    tool.execute(
      "id",
      { modDir, reference, type: "static", ...params },
      undefined,
      undefined,
      ctx,
    );
  const post = t.mock.method(globalThis, "fetch", async (_, init) => {
    const [width, height] = JSON.parse(init.body).size.split("x").map(Number);
    return arkPngResponse(
      post.mock.callCount() ? png(105, 104) : png(width, height),
    );
  });
  const generate = (name, out) =>
    call({
      type: "item",
      action: "generate",
      out,
      name,
      palette: ["#123456"],
      prompt: "Redraw",
    });
  const out = modDir + "/.preview/star_v1.png";
  mkdirSync(join(cwd, modDir, ".preview"));
  writeFileSync(join(cwd, out), "prior version");
  const [first, concurrent] = await Promise.all([
    generate("first", out),
    generate("other", out),
  ]);
  assert.equal(concurrent.details.code, "OUTPUT_BUSY");
  const { details, content } = first;
  assert.match(details.path, /star_v1_[0-9a-f-]{36}\.png$/);
  assert.equal(readFileSync(join(cwd, out), "utf8"), "prior version");
  assert.ok(content[0].text.includes("NOTE: OUTPUT_CONFLICT. Renamed to " + details.path + "."));
  assert.equal(post.mock.callCount(), 1);
  assert.equal(details.check?.dimensions, true, JSON.stringify(details));
  const read = (file) => readFileSync(join(cwd, file));
  for (const key of ["raw", "path", "comparison", "preview", "card", "request"])
    assert.ok(read(details[key]).length, key);
  assert.notEqual(details.raw, details.preview);
  assert.equal(content[1].data, read(details.preview).toString("base64"));
  assertDelivery({ details, content });
  assert.match(read(details.card).toString(), /Game textures unavailable/);
  const revised = modDir + "/.preview/star_v2.png";
  const again = await call({ action: "process", source: details.raw, out: revised });
  assert.equal(again.details.path, revised);
  assert.doesNotMatch(again.content[0].text, /OUTPUT_CONFLICT/);
  const renamed = await call({ action: "process", source: details.raw, out: revised });
  assert.match(renamed.content[0].text, /^PASS /);
  assert.ok(renamed.content[0].text.includes("NOTE: OUTPUT_CONFLICT. Renamed to " + renamed.details.path + "."));
  assert.deepEqual(read(renamed.details.path), read(revised));
  assert.deepEqual(read(again.details.path), read(details.path));
  assert.deepEqual(again.details.crop, details.geometry.crop);
  assert.equal(post.mock.callCount(), 1);
  const duplicate = await generate("first", out);
  assert.doesNotMatch(duplicate.content[0].text, /Send the item card/);
  assert.equal(duplicate.details.raw, details.raw);
  assert.match(
    duplicate.content[0].text,
    /^PARTIAL.*\nNEXT: .*previous job.*Do not regenerate.*action=process.*original\.png as reference.*raw PNG path as source/,
  );
  assert.equal(post.mock.callCount(), 1);
  const failedOut = modDir + "/.preview/unprocessed.png";
  const partial = await generate(undefined, failedOut);
  assert.equal(existsSync(join(cwd, failedOut)), false);
  assert.match(partial.content[0].text, /^PARTIAL.*\nNEXT: .*process.*crop/i);
  assert.ok(read(partial.details.raw).length);
  assert.ok(read(partial.details.request).length);
  assert.deepEqual(read(partial.details.reference), read(reference));
  assert.match(
    partial.content[0].text,
    /Omit name.*fresh name.*Do not regenerate/,
  );
  const fixed = await call({
    action: "process",
    reference: partial.details.reference,
    source: partial.details.raw,
    crop: [0, 0, 104, 104],
    palette: ["#abcdef"],
  });
  assert.equal(fixed.details.check.dimensions, true);
  assert.notDeepEqual(read(fixed.details.path), read(details.path));
  assert.equal(post.mock.callCount(), 2);
});
