import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { normalizeItemParams } from "../.pi/lib/art-item-preview.ts";
import { runArtSheet } from "../.pi/lib/art-sheet.ts";
import { encodePng } from "../.pi/lib/art-png.ts";

function setup(t) {
  const cwd = mkdtempSync(join(tmpdir(), "terraria-item-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/Blue";
  mkdirSync(join(cwd, modDir), { recursive: true });
  const reference = modDir + "/item.png";
  const rgba = Buffer.alloc(16 * 16 * 4, 120);
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
  writeFileSync(
    join(cwd, reference),
    encodePng({ width: 16, height: 16, rgba }),
  );
  const bad = { width: 16, height: 36, rgba: Buffer.alloc(16 * 36 * 4, 255) };
  writeFileSync(join(cwd, modDir, "bad.png"), encodePng(bad));
  const ctx = {
    cwd,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: modDir } },
      ],
    },
  };
  return async (p) => runArtSheet(
    normalizeItemParams({ modDir, reference, type: "item_sheet", ...p }), ctx,
  );
}

test("reject incompatible item animation inputs", async (t) => {
  const call = setup(t);
  for (const input of [
    { action: "animate", type: "static", animation: "glow" },
    { action: "animate", video: "submit", animation: "glow" },
    { action: "generate", type: "static", frames: 8 },
    { action: "generate", type: "static", sources: ["a.png", "b.png"] },
  ])
    await assert.rejects(call(input), /INVALID_\w+: .*item_sheet/);
});

test("offline animation keeps its frame count, timing and world setting", async (t) => {
  const call = setup(t);
  for (const world of [true, false]) {
    const result = await call({ action: "animate", animation: "glow", world });
    assert.equal(result.ok, true);
    assert.equal(result.animation.frames, 8);
    assert.equal(result.animation.ticksPerFrame, 15);
    assert.equal(result.animation.world, world);
    for (const key of ["output", "preview", "card"])
      assert.ok(result[key], key);
  }
});
test("offline animation checks flag visible pixels in frame gaps", async (t) => {
  const call = setup(t);
  const check = { action: "check", source: "your_mods/Blue/bad.png" };
  await assert.rejects(call(check), /INVALID_\w+: .*frames.*duration/);
  const result = await call({ ...check, frames: 2, duration: 1 });
  assert.equal(result.ok, false);
  assert.match(result.issues.join(" "), /gap/i);
});
