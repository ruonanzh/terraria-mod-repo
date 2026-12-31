import test from "node:test";
import assert from "node:assert/strict";
import { normalizeItemParams } from "../.pi/lib/art-item-preview.ts";
import { runArtSheet } from "../.pi/lib/art-sheet.ts";
import {
  mkdtempSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { encodePng } from "../.pi/lib/art-png.ts";
test("offline assembly builds a comparison card and loop", async (t) => {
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
    layers: [{ frame: 0 }],
  };
  const result = await runArtSheet({ action: "assemble", type: "npc", sheet, modDir, reference }, ctx);
  assert.equal(result.ok, true);
  const card = readFileSync(join(cwd, result.card), "utf8");
  assert.ok(card.includes("Try-on"));
  await assert.rejects(
    runArtSheet({
      action: "assemble", type: "static", reference, modDir, itemPreview: {},
      sheet: { template: "tile", rows: 1, columns: 1, step: [32, 52] },
    }, ctx),
    /INVALID_ITEM_PREVIEW/,
  );
  assert.ok(card.includes("Illustrative"));
  assert.ok(
    card.includes(
      readFileSync(join(cwd, result.wear)).toString("base64"),
    ),
  );
  for (const [i, state] of result.states.entries()) {
    const png = readFileSync(join(cwd, state.animated));
    const offset = png.indexOf("fcTL") + 24;
    assert.equal(png.readUInt16BE(offset), [8, 4, 3][i]);
    assert.equal(png.readUInt16BE(offset + 2), 60);
    for (const file of [state.strip, state.animated])
      assert.ok(
        card.includes(readFileSync(join(cwd, file)).toString("base64")),
      );
  }
  writeFileSync(
    join(cwd, reference),
    encodePng({ width: 20, height: 60, rgba: Buffer.alloc(4800, 255) }),
  );
  const food = await runArtSheet(normalizeItemParams({
    action: "check", type: "food", modDir, reference, source: reference,
  }), ctx);
  assert.equal(food.states.length, 3);
  for (const [type, template, w, h, index, ticks] of [
    ["item_sheet", "star", 22, 208, 1, 5],
    ["projectile", "bunny", 48, 320, 1, 1],
  ]) {
    writeFileSync(
      join(cwd, reference),
      encodePng({ width: w, height: h, rgba: Buffer.alloc(w * h * 4, 255) }),
    );
    const response = await runArtSheet({ action: "assemble", type, sheet: { template }, modDir, reference }, ctx);
    const html = readFileSync(join(cwd, response.card), "utf8");
    assert.equal(
      html.includes("Game textures unavailable"),
      type === "item_sheet",
    );
    const loop = readFileSync(
      join(cwd, response.states[index].animated),
    );
    assert.equal(loop.readUInt16BE(loop.indexOf("fcTL") + 24), ticks);
  }
  assert.ok(
    readFileSync(join(cwd, result.card)).includes("data:image/png"),
  );
});

test("item scene budget preserves the assembled sheet, state loop and comparison", async (t) => {
  mkdirSync(".preview", { recursive: true });
  const cwd = mkdtempSync(resolve(".preview/item-budget-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/Test",
    reference = modDir + "/ref.png";
  mkdirSync(join(cwd, modDir), { recursive: true });
  mkdirSync(join(cwd, "tools"));
  const png = (width, height) =>
    encodePng({ width, height, rgba: Buffer.alloc(width * height * 4, 255) });
  writeFileSync(join(cwd, reference), png(2, 2));
  writeFileSync(join(cwd, modDir, "stage.png"), png(240, 56));
  writeFileSync(
    join(cwd, "tools/find-game-asset-worker.ts"),
    `
    import { workerData, parentPort } from "node:worker_threads";
    import { mkdirSync, writeFileSync } from "node:fs";
    import { join } from "node:path";
    import { randomUUID } from "node:crypto";
    const dir = join(workerData.cwd, ".preview", "terraria-assets-v1");
    mkdirSync(dir, { recursive: true });
    const manifest = join(dir, randomUUID() + ".json");
    const items = workerData.params.keys.map(() => ({ png: "your_mods/Test/stage.png" }));
    writeFileSync(manifest, JSON.stringify({ items }));
    parentPort.postMessage({ manifest, success: items.length });
  `,
  );
  const ctx = {
    cwd,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: modDir } },
      ],
    },
  };
  const assemble = (count) => runArtSheet({
    action: "assemble", type: "item_sheet", reference, modDir,
    sheet: {
      template: "custom", rows: 1, columns: 1, step: [2, 2],
      states: [{ name: "world", frames: Array(count).fill(0), fps: 10 }],
    },
  }, ctx);
  const normal = await assemble(2);
  assert.match(readFileSync(join(cwd, normal.card), "utf8"), /Item preview/);
  const large = await assemble(1900);
  assert.equal(large.ok, true);
  assert.deepEqual(readFileSync(join(cwd, large.output)), png(2, 2));
  for (const path of [large.preview, large.card, large.states[0].animated])
    assert.ok(readFileSync(join(cwd, path)).length);
});
