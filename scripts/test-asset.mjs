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
