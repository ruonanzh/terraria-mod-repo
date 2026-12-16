import test from "node:test";
import assert from "node:assert/strict";
import { paste } from "../.pi/lib/static-pose-tool.ts";
import { newImage } from "../.pi/lib/static-art.ts";
import { inspectFrame, cut } from "../.pi/lib/battle-art.ts";
test("mirror and patch with partial opacity, palette and bounds checks", () => {
  const pose = newImage(2, 1),
    target = newImage(4, 3);
  pose.rgba.set([255, 0, 0, 128, 0, 255, 0, 255]);
  paste(target, [0, 0, 4, 3], pose, [1, 1], true, true);
  assert.deepEqual(
    [...target.rgba.subarray(20, 28)],
    [0, 255, 0, 255, 255, 0, 0, 128],
  );
  const result = inspectFrame(target, ["#ff0000"]);
  assert.equal(result.paletteMismatches, 1);
  assert.equal(result.alpha.partial, 1);
  assert.deepEqual(result.bounds, [1, 1, 2, 1]);
  assert.throws(
    () => paste(target, [0, 0, 4, 3], pose, [3, 0], false, true),
    /OFFSET/,
  );
  assert.throws(() => cut(target, [1, 1, 4, 3]), /INVALID_CROP/);
});
