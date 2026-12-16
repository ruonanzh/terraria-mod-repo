import test from "node:test";
import assert from "node:assert/strict";
import { assemble } from "../.pi/lib/battle-art-tool.ts";
import { newImage } from "../.pi/lib/static-art.ts";
test("swap immutable cells, repeat a source, detect changed gutters and conflicting destinations", () => {
  const ref = newImage(22, 208);
  ref.rgba.fill(11, 0, 22 * 24 * 4);
  ref.rgba.fill(22, 22 * 26 * 4, 22 * 50 * 4);
  const sheet = {
    build: "1.4.6.2/27049944",
    template: "star",
    mapping: [
      { to: 0, from: 1 },
      { to: 1, from: 0 },
      { to: 7, from: 0 },
    ],
  };
  const result = assemble("item_sheet", sheet, ref);
  assert.deepEqual(
    result.frames.map((f) => f.rgba[0]),
    [22, 11, 0, 0, 0, 0, 0, 11],
  );
  assert.equal(result.gapChanges, 0);
  const wrong = newImage(22, 208);
  ref.rgba.copy(wrong.rgba);
  wrong.rgba[22 * 24 * 4 + 3] = 255;
  assert.equal(
    assemble("item_sheet", { ...sheet, mapping: undefined }, ref, wrong)
      .gapChanges,
    1,
  );
  assert.throws(
    () =>
      assemble(
        "item_sheet",
        { ...sheet, mapping: [...sheet.mapping, { to: 0, from: 7 }] },
        ref,
      ),
    /DUPLICATE/,
  );
});
test("a lowered baseline reports drift without snapping the pose to the floor", () => {
  const reference = newImage(32, 52),
    source = newImage(32, 52);
  reference.rgba[4 * 32 * 8 + 3] = 255;
  source.rgba[4 * 32 * 10 + 3] = 255;
  const result = assemble(
    "npc",
    { build: "1.4.6.2/27049944", template: "slime" },
    reference,
    source,
  );
  assert.equal(result.checks[0].baselineDelta, 2);
  assert.equal(result.image.rgba[4 * 32 * 10 + 3], 255);
  assert.deepEqual(result.affected, ["idle", "moving", "special"]);
});
test("fully transparent measured sheets flag review and keep intentional empty component slots", () => {
  const ref = newImage(360, 224);
  const result = assemble(
    "player_skin",
    { build: "1.4.6.2/27049944", template: "skin_coat" },
    ref,
  );
  assert.deepEqual(result.issues, ["All sampled cells are empty"]);
  assert.equal(result.gapChanges, 0);
});
