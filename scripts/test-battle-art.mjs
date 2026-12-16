import test from "node:test";
import assert from "node:assert/strict";
import { layout } from "../.pi/lib/art-layout.ts";
const build = "1.4.6.2/27049944";
test("two item clocks sample eight cells and leave two rows", () => {
  const table = layout("item_sheet", { build, template: "star" }, 22, 208);
  assert.deepEqual(table.cells[7], [0, 182, 22, 24]);
  assert.deepEqual(
    table.states.map((s) => s.frames.length),
    [14, 15],
  );
  assert.throws(
    () => layout("item_sheet", { build: "unknown", template: "star" }, 22, 208),
    /BUILD/,
  );
});
test("build-specific extents cannot lose the final gap and oversized layouts are rejected", () => {
  assert.throws(
    () => layout("item_sheet", { build, template: "star" }, 22, 206),
    /SIZE/,
  );
  assert.throws(
    () => layout("hair", { build, template: "hair" }, 40, 782),
    /SIZE/,
  );
  assert.throws(
    () =>
      layout(
        "npc",
        { build, template: "custom", columns: 1025, rows: 1, step: [1, 1] },
        1025,
        1,
      ),
    /INVALID_LAYOUT/,
  );
  assert.throws(
    () =>
      layout(
        "item_sheet",
        { build, template: "star", sample: [22, 26] },
        22,
        208,
      ),
    /PRESET/,
  );
});
