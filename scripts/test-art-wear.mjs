import test from "node:test";
import assert from "node:assert/strict";
import { layout } from "../.pi/lib/art-layout.ts";
import { overlay } from "../.pi/lib/art-wear.ts";
import { newImage } from "../.pi/lib/static-art.ts";
test("hair, head, legs and composite torso keep different sampling rules", () => {
  for (const [type, template] of [
    ["equipment", "legs"],
    ["equipment", "head"],
    ["player_skin", "skin"],
  ])
    assert.deepEqual(
      layout(type, { template }, 40, 1118).cells[19],
      [0, 1064, 40, 54],
    );
  assert.equal(
    layout("equipment", { template: "coat" }, 360, 224).cells.length,
    36,
  );
  const hair = layout("hair", { template: "hair" }, 40, 784);
  assert.equal(hair.cells[13][3], 54);
  assert.deepEqual(hair.states[0].frames.slice(0, 8), [0, 0, 0, 0, 0, 0, 0, 1]);
});
test("hair sampling preserves stride and body frames for both widths", () => {
  for (const [width, other] of [[40, 42], [42, 40]]) {
    const sheet = { template: "hair" };
    const base = layout("hair", sheet, width, 784);
    assert.deepEqual(base.cells[13], [0, 728, width, 54]);
    for (const height of [54, 56]) {
      const sampled = layout("hair", { ...sheet, sample: [width, height] }, width, 784);
      assert.deepEqual(sampled.cells[13], [0, 728, width, height]);
      assert.deepEqual(sampled.states, base.states);
    }
    for (const sample of [[other, 54], [width, 55], [width, 56, 1]]) {
      assert.throws(() => layout("hair", { ...sheet, sample }, width, 784));
    }
  }
});
test("ordered layers with tint and partial alpha", () => {
  const a = newImage(1, 1),
    b = newImage(1, 1);
  a.rgba.fill(255);
  b.rgba.set([255, 0, 0, 128]);
  const image = overlay(
    [1, 1],
    [{ source: "base", tint: "#0000ff" }, { frame: 0 }],
    [b],
    () => a,
  );
  assert.deepEqual([...image.rgba], [128, 0, 127, 255]);
});
