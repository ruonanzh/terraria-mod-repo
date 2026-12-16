import assert from "node:assert/strict";
import test from "node:test";
import { layout } from "../.pi/lib/art-layout.ts";
import { newImage } from "../.pi/lib/static-art.ts";
import { decodePng } from "../.pi/lib/art-png.ts";
import { composeItemScenes } from "../.pi/lib/item-scenes.ts";

const stage = {
  slot: newImage(52, 52),
  world: newImage(112, 80),
  player: newImage(112, 80),
  groundY: 65,
  hand: [68, 38],
};
function pixel(bytes, x, y) {
  const img = decodePng(bytes);
  return img.rgba.readUInt32BE((y * img.width + x) * 4);
}
test("native placement, source over, reflected grip and player", () => {
  const a = newImage(4, 2),
    b = newImage(4, 2);
  b.rgba.writeUInt32BE(0xff000080);
  stage.player.rgba.writeUInt32BE(0x876543ff);
  stage.slot.rgba.writeUInt32BE(0x0000ffff, 4 * (25 * 52 + 24));
  const s = composeItemScenes(stage, a, b, { held: true, grip: [1, 1] });
  assert.equal(s.held, "shown");
  assert.equal(pixel(s.slot.finished, 24, 25), 0x80007fff);
  assert.equal(pixel(s.slot.original, 24, 25), 0x0000ffff);
  assert.equal(pixel(s.world.finished, 54, 63), 0xff000080);
  assert.equal(pixel(s.right.finished, 67, 37), 0xff000080);
  assert.equal(pixel(s.left.finished, 44, 37), 0xff000080);
  assert.equal(pixel(s.left.finished, 111, 0), 0x876543ff);
  assert.equal(stage.player.rgba[4 * (38 * 112 + 68) + 3], 0);
});
test("slot fits, transparent margins do not count as lost pixels", () => {
  const a = newImage(128, 4);
  const hidden = composeItemScenes(stage, a, a, { held: false });
  assert.equal(hidden.held, "hidden");
  assert.equal(hidden.clipped, false);
  a.rgba.fill(255);
  const s = composeItemScenes(stage, a, a, {});
  assert.equal(s.held, "pending");
  assert.equal(s.right, undefined);
  assert.equal(s.clipped, true);
  assert.equal(pixel(s.slot.finished, 10, 25), 0xffffffff);
  assert.equal(pixel(s.slot.finished, 9, 25), 0);
});
test("star animation timing and sequences", () => {
  const a = newImage(22, 208);
  const s = composeItemScenes(
    stage,
    a,
    a,
    {},
    layout("item_sheet", { template: "star" }, 22, 208),
  );
  for (const [bytes, n] of [
    [s.slot.finished, 14],
    [s.world.original, 15],
  ]) {
    assert.equal(bytes.readUInt32BE(bytes.indexOf("acTL") + 4), n);
    assert.equal(
      bytes.readUInt32BE(bytes.indexOf("fcTL") + 24),
      5 * 65536 + 60,
    );
  }
});
test("food inventory and drop exclude padding, held uses full middle", () => {
  const a = newImage(4, 18);
  a.rgba.fill(255, 4 * 4 * 4, 4 * 4 * 12);
  const s = composeItemScenes(
    stage,
    a,
    a,
    { held: true, grip: [0, 0] },
    { ...layout("item_sheet", { template: "food" }, 4, 18), template: "food" },
  );
  assert.equal(pixel(s.world.finished, 54, 64), 0);
  assert.equal(pixel(s.slot.finished, 24, 28), 0);
  assert.equal(pixel(s.right.finished, 68, 43), 0xffffffff);
});

test("custom sheet fallback samples one cell and grip bounds use its local size", () => {
  const a = newImage(8, 4);
  for (let y = 0; y < 4; y++)
    a.rgba.fill(255, 4 * (8 * y + 4), 4 * (8 * y + 8));
  const table = layout(
    "item_sheet",
    { template: "custom", columns: 2, rows: 1, step: [4, 4] },
    8,
    4,
  );
  const s = composeItemScenes(stage, a, a, { held: true }, table);
  assert.equal(pixel(s.world.finished, 56, 64), 0);
  assert.equal(pixel(s.right.finished, 68, 38), 0);
  assert.throws(
    () => composeItemScenes(stage, a, a, { held: true, grip: [4, 0] }, table),
    /INVALID_ITEM_GRIP/,
  );
});
test("default grip follows visible bounds through padding and reflection", () => {
  const a = newImage(24, 20);
  for (let y = 3; y <= 13; y++)
    a.rgba.fill(255, 4 * (y * 24 + 8), 4 * (y * 24 + 18));
  const s = composeItemScenes(stage, newImage(24, 20), a, { held: true });
  for (const [pair, x, outside] of [
    [s.right, 66, 65],
    [s.left, 45, 46],
  ]) {
    assert.equal(pixel(pair.finished, x, 32), 0xffffffff);
    assert.equal(pixel(pair.finished, outside, 32), 0);
    assert.equal(pixel(pair.finished, x, 31), 0);
    assert.equal(pixel(pair.original, x, 32), 0);
  }
});
test("held animation uses one grip across moving frames", () => {
  const a = newImage(16, 8);
  a.rgba.writeUInt32BE(0xffffffff, 4 * (16 * 3 + 5));
  a.rgba.writeUInt32BE(0xffffffff, 4 * (16 * 3 + 8 + 1));
  for (const frames of [
    [0, 1],
    [1, 0],
  ]) {
    const table = layout(
      "item_sheet",
      {
        template: "custom",
        columns: 2,
        rows: 1,
        step: [8, 8],
        states: [{ name: "held", frames, fps: 5 }],
      },
      16,
      8,
    );
    const s = composeItemScenes(stage, a, a, { held: true }, table);
    const bytes = s.right.finished;
    assert.equal(bytes.readUInt32BE(bytes.indexOf("acTL") + 4), 2);
    assert.equal(pixel(bytes, frames[0] === 0 ? 70 : 66, 38), 0xffffffff);
  }
});
