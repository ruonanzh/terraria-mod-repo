import test from "node:test";
import assert from "node:assert/strict";
import { loadItemStage } from "../.pi/lib/item-stage.ts";
const root = process.cwd();
test("stage preserves cancellation and tolerates missing assets", async () => {
  const signal = AbortSignal.abort();
  await assert.rejects(
    loadItemStage(root, root, signal),
    (e) => e === signal.reason,
  );
  assert.equal(await loadItemStage(import.meta.dirname, root), undefined);
});
test(
  "vanilla stage and palm",
  { skip: process.env.TERRARIA_ASSET_LIVE !== "1" },
  async () => {
    const {
      slot,
      world,
      player,
      groundY,
      hand: [x, y],
    } = await loadItemStage(root, root);
    assert.deepEqual([slot.width, slot.height], [52, 52]);
    for (const image of [world, player]) {
      assert.deepEqual([image.width, image.height], [112, 80]);
      assert.ok(image.rgba.every((v, i) => i % 4 !== 3 || v === 255));
    }
    const p = 4 * (y * 112 + x);
    assert.notDeepEqual(
      player.rgba.subarray(p, p + 4),
      world.rgba.subarray(p, p + 4),
    );
    assert.deepEqual(
      player.rgba.subarray(groundY * 448),
      world.rgba.subarray(groundY * 448),
    );
  },
);
