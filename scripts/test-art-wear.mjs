import test from "node:test";
import assert from "node:assert/strict";
import { layout } from "../.pi/lib/art-layout.ts";
import { overlay } from "../.pi/lib/art-wear.ts";
import { newImage } from "../.pi/lib/static-art.ts";
test("hair, head, legs and composite torso keep different sampling rules", () => {
  const build = "1.4.6.2/27049944";
  for (const [type, template] of [
    ["equipment", "legs"],
    ["equipment", "head"],
    ["player_skin", "skin"],
  ])
    assert.deepEqual(
      layout(type, { template, build }, 40, 1118).cells[19],
      [0, 1064, 40, 54],
    );
  assert.equal(
    layout("equipment", { template: "coat", build }, 360, 224).cells.length,
    36,
  );
  const hair = layout("hair", { template: "hair", build }, 40, 784);
  assert.equal(hair.cells[13][3], 54);
  assert.deepEqual(hair.states[0].frames.slice(0, 8), [0, 0, 0, 0, 0, 0, 0, 1]);
  assert.equal(
    layout("hair", { template: "hair", build: "1.4.4.9+2026.10.3.1" }, 40, 784)
      .cells[13][3],
    56,
  );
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
