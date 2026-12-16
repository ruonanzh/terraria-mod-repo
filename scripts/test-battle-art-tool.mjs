import test from "node:test";
import assert from "node:assert/strict";
import { runArtSheet } from "../.pi/lib/art-sheet.ts";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { newImage } from "../.pi/lib/static-art.ts";
import { encodePng, decodePng } from "../.pi/lib/art-png.ts";
test("single page remake preserves all other Guide cells and cannot overwrite an old job", async (t) => {
  mkdirSync(".preview", { recursive: true });
  const cwd = mkdtempSync(".preview/sheet-");
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/Test",
    reference = modDir + "/base.png",
    source = modDir + "/page.png";
  mkdirSync(join(cwd, modDir), { recursive: true });
  const base = newImage(40, 1456),
    page = newImage(280, 112);
  base.rgba.fill(255);
  page.rgba.fill(55);
  writeFileSync(join(cwd, reference), encodePng(base));
  writeFileSync(join(cwd, source), encodePng(page));
  const ctx = {
    cwd,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: modDir } },
      ],
    },
  };
  const mapping = Array.from({ length: 14 }, (_, i) => ({
    to: i + 2,
    crop: [40 * (i % 7), 56 * Math.floor(i / 7), 40, 56],
  }));
  const p = {
    action: "assemble",
    type: "town_npc",
    reference,
    source,
    modDir,
    name: "walk",
    sheet: { template: "guide", build: "1.4.6.2/27049944", mapping },
  };
  const result = await runArtSheet(p, ctx);
  assert.equal(result.ok, true);
  const actual = decodePng(readFileSync(join(cwd, result.output)));
  base.rgba.fill(55, 40 * 56 * 4 * 2, 40 * 56 * 4 * 16);
  assert.deepEqual(actual.rgba, base.rgba);
  await assert.rejects(runArtSheet(p, ctx), /CONFLICT/);
  await assert.rejects(
    runArtSheet({ ...p, source: "your_mods/Other/page.png" }, ctx),
    /INVALID_PATH/,
  );
  await assert.rejects(runArtSheet(p, ctx, AbortSignal.abort()), /abort/i);
});
