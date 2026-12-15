import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRecipe, checkEvent } from "../tools/headless-test/run.ts";
import { managed } from "../.pi/lib/tml-build.ts";

const expected = { run: "fresh", name: "LabClay", count: 7 };
const hit = {
  owner: "LabClay",
  active: true,
  product: 133,
  quantity: 1,
  ingredients: [{ type: 2, count: 7 }],
  tiles: [],
  conditions: 0,
  groups: [],
};
const receipt = {
  run: "fresh",
  loaded: ["LabClay", "LabObserver", "ModLoader"],
  dedicated: true,
  hits: [hit],
  clay: 133,
  dirt: 2,
};
test("recipe requires a fresh receipt and exactly one matching recipe", () => {
  checkRecipe(receipt, expected);
  for (const bad of [
    { run: "old" },
    { hits: [] },
    { hits: [hit, hit] },
    { loaded: [] },
    { hits: [{ ...hit, conditions: 1 }] },
  ])
    assert.throws(() => checkRecipe({ ...receipt, ...bad }, expected));
  for (const count of [undefined, 0, 8])
    assert.throws(() => checkRecipe(receipt, { ...expected, count }));
});
test("a custom recipe requires a nonempty exact list of observed records", () => {
  const other = { ...hit, product: 50, quantity: 2 };
  const assertion = { run: receipt.run, name: hit.owner, count: [other] };
  checkRecipe({ ...receipt, hits: [other] }, assertion);
  assert.throws(() => checkRecipe(receipt, assertion));
  assert.throws(() =>
    checkRecipe({ ...receipt, hits: [] }, { ...assertion, count: [] }),
  );
});
test("stale world event cannot acknowledge a command", () => {
  assert.throws(() =>
    checkEvent({ run: "old" }, "fresh", 0, "observe", "world", "LabClay"),
  );
});
test("timeout stops only owned child and waits for close", async () => {
  let child;
  await assert.rejects(
    managed(
      process.execPath,
      ["-e", "setInterval(()=>{},1000)"],
      {},
      100,
      (p) => {
        child = p;
      },
    ),
    /timeout/,
  );
  assert.ok(child.exitCode !== null || child.signalCode !== null);
});
