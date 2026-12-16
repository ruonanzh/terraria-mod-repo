import test from "node:test";
import assert from "node:assert/strict";
import register from "../.pi/extensions/generate-2d-asset.ts";
import {
  existsSync,
  mkdtempSync,
  writeFileSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encodePng } from "../.pi/lib/art-png.ts";
import { fileURLToPath } from "node:url";

test("recolor schema identifies required inputs with desktop TypeBox", async (t) => {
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
  extension.default({
    registerTool(tool) {
      fields = tool.parameters.properties;
    },
  });
  assert.match(fields.mode.description, /Required for action=recolor/);
  assert.match(fields.map.description, /Required for mode=map/);
  assert.match(
    fields.targetColor.description,
    /Required for mode=hue.*non-gray/,
  );
  assert.match(fields.gradient.description, /Required for mode=gradient/);
  assert.match(fields.recolor.description, /action=process only/);
  assert.match(fields.mask.description, /process.*recolor/);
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
  for (const options of [
    hue,
    { action: "recolor", mode: "gradient", gradient: ["#000000", "#ff0000"] },
  ]) {
    const painted = await call(options);
    assert.equal(painted.details.ok, true);
    assert.match(painted.content[0].text, /Review and annotate/);
    assert.equal(painted.content[1].mimeType, "image/png");
  }
  for (const extra of [
    { source: mixed },
    { video: "submit" },
    { sheet: {} },
    { prompt: "art" },
    { palette: ["#000000"] },
    { recolor: {} },
    { crop: [0, 0, 2, 2] },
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
  assert.match(result.content[0].text, /Review and annotate/);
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
        build: "fixture",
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
