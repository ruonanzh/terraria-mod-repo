import test from "node:test";
import assert from "node:assert/strict";
import { check, sleeve, bodyDigest } from "./acceptance/phase2/check.mjs";

test("changing the cuff leaves all other cells unchanged", () => {
  const a = sleeve(false),
    b = sleeve(true);
  assert.equal(a.length, 360 * 224 * 4);
  const changed = [];
  for (let i = 0; i < a.length; i += 4)
    if (!a.subarray(i, i + 4).equals(b.subarray(i, i + 4)))
      changed.push([(i / 4) % 360, Math.floor(i / 1440)]);
  assert.deepEqual(changed, [
    [90, 30],
    [91, 30],
    [90, 31],
    [91, 31],
  ]);
});
test("reject missing cells, wrong station and lost stacks", () => {
  const ok = {
    cost: 7,
    craft: [
      [0, 6, 0],
      [0, 7, 0],
      [1, 0, 1],
      [1, 1, 1],
    ],
    vanilla: [1, 0, 3],
    stack: [10, 10, 2, 9999],
    shop: [0, 1, 0, 1],
    hud: [false, true, false],
    frames: [0, 18, 36, 54],
    drops: [2, 2],
    chat: ["Keepsake 7", "\u7eaa\u5ff5\u54c1 7", "Keepsake 7"],
  };
  check(ok, 7);
  for (const bad of [
    { frames: [0, 18, 36, 36] },
    { craft: [[1, 6, 0]] },
    { stack: [10, 10, 1, 9999] },
  ])
    assert.throws(() => check({ ...ok, ...bad }, 7));
});

test("packaged sleeve hash changes with the project revision", () => {
  assert.notEqual(bodyDigest(7), bodyDigest(8));
  assert.throws(() => bodyDigest(0));
});

test("saved chest rejects a new world, repeated checkpoint, unexpected item loss and control drift", async () => {
  const { checkChest } = await import("./acceptance/phase2/check.mjs");
  const saved = {
    world: 42,
    previous: "cold",
    clay: 10,
    split: [10, 2],
    total: 22,
    dirt: 31,
    limit: 9999,
  };
  checkChest({ ...saved, previous: "", clay: 12, total: 24 }, 42, "", 0);
  checkChest(saved, 42, "cold", 0);
  for (const bad of [
    { world: 43 },
    { previous: "fresh" },
    { previous: "" },
    { clay: 12 },
    { split: [10, 0] },
    { total: 24 },
    { dirt: 30 },
    { limit: 10 },
  ])
    assert.throws(() => checkChest({ ...saved, ...bad }, 42, "cold", 0));
  checkChest({ ...saved, limit: 10 }, 42, "cold", 7);
});
