import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { encodePng } from "../.pi/lib/art-png.ts";
import { runArtGeneration } from "../.pi/lib/art-generation.ts";
import {
  arkPngResponse,
  useArkImageCredential,
} from "./fixtures/ark-image.mjs";

test("paid image stores numbered references and blocks repeat billing", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "paid-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  useArkImageCredential(t, cwd);
  const modDir = "your_mods/test";
  mkdirSync(join(cwd, modDir), { recursive: true });
  const reference = modDir + "/slot.png";
  const png = (width) =>
    encodePng({
      width,
      height: width,
      rgba: Buffer.alloc(width * width * 4, 255),
    });
  writeFileSync(join(cwd, reference), png(52));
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
  const call = (extra) =>
    runArtGeneration(
      {
        modDir,
        reference,
        mask: reference,
        palette: ["#FFFFFF"],
        name: "slot",
        prompt: "Redraw",
        action: "generate",
        type: "static",
        ...extra,
      },
      ctx,
      { getSettings: () => ({}) },
    );
  const post = t.mock.method(globalThis, "fetch", async (_, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.image.length, 3);
    const [width, height] = body.size.split("x").map(Number);
    return arkPngResponse(
      encodePng({ width, height, rgba: Buffer.alloc(width * height * 4, 255) }),
    );
  });
  const invalid = await call({ itemPreview: { grip: [52, 0] } });
  assert.match(invalid.code, /INVALID_ITEM_PREVIEW/);
  for (const extra of [
    { type: "item_sheet" },
    { type: "item_sheet", sheet: { template: "star" } },
    { sheet: { template: "tile" } },
  ]) {
    const rejected = await call({ ...extra, itemPreview: {} });
    assert.equal(rejected.code, "INVALID_ITEM_PREVIEW");
  }
  assert.equal(post.mock.callCount(), 0);
  const result = await call({ itemPreview: { held: true } });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.match(
    readFileSync(join(cwd, result.card), "utf8"),
    /Game textures unavailable/,
  );
  assert.equal((await call({})).code, "OUTPUT_EXISTS");
  assert.equal((await call({ modDir: "your_mods/other" })).ok, false);
  assert.equal(post.mock.callCount(), 1);
  const atlas = modDir + "/atlas.png";
  writeFileSync(
    join(cwd, atlas),
    encodePng({
      width: 360,
      height: 224,
      rgba: Buffer.alloc(360 * 224 * 4, 255),
    }),
  );
  const pose = {
    reference: atlas,
    name: "poses",
    pose: true,
    playerRef: reference,
    mask: undefined,
  };
  assert.equal((await call({ ...pose, canvas: [8, 8] })).ok, false);
  assert.equal((await call({ ...pose, block: 7 })).ok, false);
  assert.equal(post.mock.callCount(), 1);
  const result2 = await call(pose);
  assert.deepEqual(result2.geometry.canvas, [1440, 896]);
  const receipt = JSON.parse(readFileSync(join(cwd, result2.request)));
  assert.deepEqual(receipt.references, [
    "style.png",
    "identity.png",
    "palette.png",
  ]);
  assert.equal(receipt.recipe.grid.block, 2);
  assert.doesNotMatch(
    readFileSync(join(cwd, result.request), "utf8"),
    /ark-fixture-key/,
  );
});
