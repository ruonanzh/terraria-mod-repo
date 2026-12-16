import test from "node:test";
import assert from "node:assert/strict";
import { layout } from "../.pi/lib/art-layout.ts";
test("custom 4 by 4 and measured layouts stay distinct", () => {
  const custom = {
    template: "custom",
    step: [4, 4],
    columns: 4,
    rows: 4,
  };
  assert.deepEqual(layout("npc", custom, 16, 16).cells[15], [12, 12, 4, 4]);
  assert.throws(
    () =>
      layout(
        "npc",
        { ...custom, states: [{ name: "move", frames: [16] }] },
        16,
        16,
      ),
    /INVALID_STATE/,
  );
  assert.throws(
    () => layout("npc", { template: "bunny" }, 48, 320),
    /TYPE/,
  );
  assert.deepEqual(
    layout("projectile", { template: "bunny" }, 48, 320).states[1]
      .frames,
    [0, 1, 2, 3, 4, 5, 6],
  );
  assert.deepEqual(
    layout("npc", { template: "slime" }, 32, 52).states.map(
      (s) => s.counterStep,
    ),
    [1, 2, 3],
  );
  assert.equal(
    layout("town_npc", { template: "cat" }, 44, 1120).cells.length,
    28,
  );
  assert.deepEqual(
    layout(
      "item_sheet",
      { template: "food" },
      18,
      60,
    ).states.map((s) => s.frames),
    [[0], [1], [2]],
  );
});
