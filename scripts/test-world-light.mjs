import test from "node:test";
import assert from "node:assert/strict";
import { shade } from "../tools/world/texture/light.mjs";

test("vanilla lamps switch off, solid blocks attenuate light and stained glass admits surface daylight", () => {
  function draw(source, obstacle = false, surface = 8) {
    const ctx = { width: 1, height: 1, rgba: Buffer.alloc(4, 180) };
    const tile = (x, y) => (y === 1 && x === 0 ? source : { wallId: 1, blockId: x === 2 && obstacle ? 1 : undefined });
    shade(
      ctx,
      { x: 4, y: 1, width: 1, height: 1 },
      1,
      { width: 9, height: 3 },
      tile,
      { solid: [false, true] },
      surface,
    );
    return [...ctx.rgba.subarray(0, 3)];
  }
  const lamp = { wallId: 1, blockId: 93, frameX: 0, frameY: 0 };
  const off = draw({ ...lamp, frameX: 18 });
  assert.ok(draw(lamp)[0] > draw(lamp, true)[0]);
  assert.ok(draw(lamp, true)[0] > off[0]);
  for (const blockId of [4, 34, 42]) {
    assert.ok(draw({ wallId: 1, blockId, frameX: 0, frameY: 0 })[0] > off[0]);
    assert.deepEqual(draw({ wallId: 1, blockId, frameX: blockId === 34 ? 54 : blockId === 4 ? 66 : 18 }), off);
  }
  const fireplace = { wallId: 1, blockId: 405, frameX: 18, frameY: 18 };
  assert.ok(draw(fireplace)[0] > off[0]);
  assert.deepEqual(draw({ ...fireplace, frameX: 72 }), off);
  const glass = draw({ wallId: 90 });
  assert.ok(glass[2] > glass[0]);
  assert.deepEqual(draw({ wallId: 90 }, false, 0), off);
});
