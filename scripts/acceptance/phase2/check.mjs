import assert from "node:assert/strict";

import { createHash } from "node:crypto";

export function bodyDigest(cost) {
  assert.ok([7, 8].includes(cost));
  return createHash("sha256")
    .update(sleeve(cost === 8))
    .digest("hex");
}
export function sleeve(changed) {
  const pixels = Buffer.alloc(360 * 224 * 4);
  for (let y = 0; y < 224; y++)
    for (let x = 0; x < 360; x++) {
      const u = x % 40,
        v = y % 56;
      if (u >= 10 && u < 26 && v >= 20 && v < 34)
        pixels.writeUInt32BE(
          changed && x >= 90 && x < 92 && y >= 30 && y < 32
            ? 0xff8844ff
            : v < 30
              ? 0x207f91ff
              : 0xf5d681ff,
          (y * 360 + x) * 4,
        );
    }
  return pixels;
}
export function check(r, cost, phase) {
  assert.equal(r.cost, cost);
  assert.deepEqual(r.craft, [
    [0, cost - 1, 0],
    [0, cost, 0],
    [1, 0, 1],
    [1, 1, 1],
  ]);
  assert.deepEqual(r.vanilla, [1, 0, 3]);
  assert.deepEqual(r.stack, [10, 10, 2, 9999]);
  assert.deepEqual(r.shop, [0, 1, 0, 1]);
  assert.deepEqual(r.hud, [false, true, false]);
  assert.deepEqual(r.frames, [0, 18, 36, 54]);
  assert.deepEqual(r.drops, phase === "fresh" ? [] : [2, 2]);
  assert.deepEqual(r.chat, [
    `Keepsake ${cost}`,
    `\u7eaa\u5ff5\u54c1 ${cost}`,
    `Keepsake ${cost}`,
  ]);
}

export function checkChest(chest, world, previous, cost) {
  assert.ok(Number.isInteger(world) && world !== 0);
  assert.deepEqual(chest, {
    world,
    previous,
    // WorldFile.FixAgainstExploits clamps the single over-limit stack.
    // Removing the mod restores the limit but cannot recover the missing two.
    clay: previous ? 10 : 12,
    split: [10, 2],
    total: previous ? 22 : 24,
    dirt: 31,
    limit: cost ? 10 : 9999,
  });
}
