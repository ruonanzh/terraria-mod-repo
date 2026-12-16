import test from "node:test";
import assert from "node:assert/strict";
import register from "../.pi/extensions/generate-2d-asset.ts";
import {
  mkdtempSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { encodePng } from "../.pi/lib/art-png.ts";
test("registered assembler delivers a comparison card and loop with no network settings", async (t) => {
  let tool;
  register({
    registerTool(value) {
      tool = value;
    },
    getSettings() {
      throw Error("offline");
    },
  });
  mkdirSync(".preview", { recursive: true });
  const cwd = mkdtempSync(resolve(".preview/sheet-extension-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/Sheet",
    reference = modDir + "/ref.png";
  mkdirSync(join(cwd, modDir), { recursive: true });
  writeFileSync(
    join(cwd, reference),
    encodePng({ width: 32, height: 52, rgba: Buffer.alloc(32 * 52 * 4, 255) }),
  );
  const ctx = {
    cwd,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: modDir } },
      ],
    },
  };
  const sheet = {
    template: "slime",
    build: "1.4.6.2/27049944",
    layers: [{ frame: 0 }],
  };
  const result = await tool.execute(
    "id",
    { action: "assemble", type: "npc", sheet, modDir, reference },
    undefined,
    undefined,
    ctx,
  );
  assert.equal(result.details.ok, true);
  assert.equal(result.content[1].mimeType, "image/png");
  const card = readFileSync(join(cwd, result.details.card), "utf8");
  assert.ok(card.includes("Try-on"));
  assert.ok(card.includes("Illustrative"));
  assert.ok(
    card.includes(
      readFileSync(join(cwd, result.details.wear)).toString("base64"),
    ),
  );
  for (const [i, state] of result.details.states.entries()) {
    const png = readFileSync(join(cwd, state.animated));
    const offset = png.indexOf("fcTL") + 24;
    assert.equal(png.readUInt16BE(offset), [8, 4, 3][i]);
    assert.equal(png.readUInt16BE(offset + 2), 60);
    for (const file of [state.strip, state.animated])
      assert.ok(
        card.includes(readFileSync(join(cwd, file)).toString("base64")),
      );
  }
  for (const [type, template, w, h, index, ticks] of [
    ["item_sheet", "star", 22, 208, 1, 5],
    ["projectile", "bunny", 48, 320, 1, 1],
  ]) {
    writeFileSync(
      join(cwd, reference),
      encodePng({ width: w, height: h, rgba: Buffer.alloc(w * h * 4, 255) }),
    );
    const response = await tool.execute(
      "id",
      {
        action: "assemble",
        type,
        sheet: { template, build: sheet.build },
        modDir,
        reference,
      },
      undefined,
      undefined,
      ctx,
    );
    const loop = readFileSync(
      join(cwd, response.details.states[index].animated),
    );
    assert.equal(loop.readUInt16BE(loop.indexOf("fcTL") + 24), ticks);
  }
  assert.ok(
    readFileSync(join(cwd, result.details.card)).includes("data:image/png"),
  );
});
