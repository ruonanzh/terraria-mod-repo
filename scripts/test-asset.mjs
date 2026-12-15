import test from "node:test";
import assert from "node:assert/strict";
import { encodePng, decodePng } from "../.pi/lib/art-png.ts";
import { straightAlpha } from "../tools/asset-image.ts";
test("Glow_1, zero alpha and unrecoverable channels", () => {
  const rgba = Buffer.from([13, 21, 65, 127, 0, 0, 0, 0, 190, 111, 10, 100]);
  assert.equal(straightAlpha(rgba), 1);
  assert.deepEqual(
    [...decodePng(encodePng({ width: 3, height: 1, rgba })).rgba],
    [26, 42, 131, 127, 0, 0, 0, 0, 255, 255, 26, 100],
  );
});

// Adapted from STS2 6a9e411 scripts/test-generate-2d-asset.mjs.
test("chat preview targets preserve spaces, parentheses, hashes and percent signs", async () => {
  const { previewMarkdown } = await import("../.pi/lib/asset-worker.ts");
  const path = ".preview/terraria-assets-v1/Character (Test) #1%/preview.png";
  const target =
    ".preview/terraria-assets-v1/Character%20%28Test%29%20%231%25/preview.png";
  assert.equal(
    previewMarkdown(path),
    "![Texture comparison](" +
      target +
      ")\n\n[Open texture comparison](" +
      target +
      ")",
  );
});
