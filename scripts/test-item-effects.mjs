import assert from "node:assert/strict";
import { itemEffects } from "../.pi/lib/item-effects.ts";
import { newImage, measureGrid } from "../.pi/lib/static-art.ts";
import { encodePng } from "../.pi/lib/art-png.ts";

const sprite = newImage(26, 26);
for (let y = 1; y < 25; y++)
  for (let x = 1; x < 25; x++)
    sprite.rgba.set([40, 120, 210, 220], 4 * (y * 26 + x));
const original = Buffer.from(sprite.rgba);
const alpha = (image) => image.rgba.filter((_, i) => i % 4 === 3);
for (const effect of ["pulse", "shine", "glow", "twinkle"]) {
  const result = itemEffects(sprite, effect, 8);
  assert.deepEqual(result, itemEffects(sprite, effect, 8));
  assert.equal(result.frames.length, 8);
  assert.equal(
    new Set(result.frames.map((f) => f.rgba.toString("hex"))).size >= 2,
    true,
  );
  for (const frame of result.frames) {
    assert.deepEqual(measureGrid(encodePng(frame), 2).origin, [1, 1]);
    if (effect !== "pulse") assert.deepEqual(alpha(frame), alpha(sprite));
    if (effect === "glow") assert.equal(frame.rgba[108], 40);
  }
  if (effect === "pulse") {
    const areas = result.frames.map((f) => alpha(f).filter(Boolean).length);
    assert.equal(areas[0], 576);
    assert.ok(Math.max(...areas) > 576);
    assert.equal(areas.at(-1), 576);
  }
  assert.deepEqual(original, sprite.rgba);
}
for (const args of [
  ["invalid", 2],
  ["shine", 1],
  ["pulse", 65],
  ["glow", 2, 0],
  ["shine", 2, NaN],
  ["pulse", 2, 2],
])
  assert.throws(() => itemEffects(sprite, ...args), /^[A-Za-z]+: [A-Z_]+:/);
assert.throws(() => itemEffects(newImage(600, 600), "shine", 64));
assert.throws(() => itemEffects(newImage(4, 4), "pulse", 8));
const tiny = newImage(2, 2);
tiny.rgba.fill(255);
assert.ok(itemEffects(tiny, "pulse", 2).issues.length);
const beat = itemEffects(tiny, "pulse", 2, 0.01).frames;
assert.deepEqual(
  beat.map((f) => alpha(f).filter(Boolean).length),
  [4, 36],
);
const lit = newImage(26, 26);
for (let y = 1; y < 25; y++)
  for (let x = 1; x < 25; x++)
    lit.rgba.set(
      x < 13 ? [8, 12, 25, 255] : [135, 198, 236, 255],
      4 * (26 * y + x),
    );
let sparkle = false;
for (const frame of itemEffects(lit, "twinkle", 8).frames) {
  for (let y = 3; y < 23; y++)
    for (let x = 3; x < 23; x++) {
      const i = 4 * (26 * y + x);
      if (x < 13) assert.equal(frame.rgba[i], 8);
      else if (frame.rgba[i] > 135) sparkle = true;
    }
}
assert.ok(sparkle);
