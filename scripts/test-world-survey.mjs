import assert from "node:assert/strict";
import test from "node:test";
import { survey } from "../tools/world/survey.mjs";
import { readWld } from "../vendor/terraria-world-file/codec.mjs";
import { fixtureWorld } from "./fixtures/world.mjs";

test("surface survey separates an edge ocean, inland lake and small puddle and ignores a floating platform", async () => {
  const raw = await readWld(fixtureWorld()),
    tiles = raw.worldTiles.tiles;
  for (let x = 0; x < 140; x++) {
    for (let y = 260; y < 340; y++) tiles.setTile(x, y, { blockId: 147 });
    if (x < 24 || (x >= 60 && x < 80) || x > 120)
      for (let y = x > 120 ? 259 : 254; y < 260; y++) tiles.setTile(x, y, { liquidType: 1, liquidAmount: 255 });
  }
  tiles.setTile(90, 100, { blockId: 1 });
  const r = survey(raw);
  assert.equal(r.surfaceProfile[90], 260);
  assert.equal(r.surfaceProfile[170], null);
  assert.equal(r.surfaceBiomes[0].biome, "snow");
  assert.deepEqual(
    r.waterBodies.map((b) => b.kind),
    ["lake", "ocean"],
  );
  assert.equal(r.waterBodies[0].maxDepthTiles, 6);
  assert.equal(r.waterBodies[0].openSurfaceWidthTiles, 20);
  assert.equal(r.waterBodies[0].volumeTiles, 120);
  assert.equal(r.tileCounts[147], 140 * 80);
});
