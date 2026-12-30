// Offline adaptation of the LabWorld survey. These are terrain estimates.
import { readFileSync } from "node:fs";
import { TileFlag } from "./viewer/tile-flags.mjs";

const groups = {
  forest: "Grass GolfGrass",
  desert: "Sand Sandstone HardenedSand",
  snow: "SnowBlock IceBlock BreakableIce",
  jungle: "JungleGrass",
  corruption: "CorruptGrass CorruptJungleGrass Ebonstone Ebonsand CorruptIce CorruptHardenedSand CorruptSandstone",
  crimson: "CrimsonGrass CrimsonJungleGrass Crimstone Crimsand FleshIce CrimsonHardenedSand CrimsonSandstone",
  hallow: "HallowedGrass GolfGrassHallowed Pearlstone Pearlsand HallowedIce HallowHardenedSand HallowSandstone",
  mushroom: "MushroomGrass MushroomBlock",
  dungeon: "BlueDungeonBrick GreenDungeonBrick PinkDungeonBrick",
  ash: "Ash AshGrass",
};
const solid = [],
  labels = [],
  biome = [];
const rows = readFileSync(new URL("../../docs/game-data/tiles.tsv", import.meta.url), "utf8")
  .trimEnd()
  .split(/\r?\n/);
for (const row of rows.slice(1)) {
  const [id, key, , , isSolid] = row.split("\t");
  solid[id] =
    isSolid === "true" && !/Cloud|Platform|^Living(Wood|Mahogany)|^(Cactus|LeafBlock|Sunplate)$/.test(key);
  labels[id] = key;
  for (const [name, keys] of Object.entries(groups)) if (keys.split(" ").includes(key)) biome[id] = name;
}

export function survey({ header, worldTiles: { tiles: t } }) {
  const { width, height, flags, blockId } = t;
  const tileCounts = {},
    surfaceProfile = Array(width).fill(null);
  const waterline = new Int32Array(width).fill(-1);
  const active = (i) => flags[i] & TileFlag.IS_BLOCK_ACTIVE;
  const ground = (i) => active(i) && !(flags[i] & TileFlag.ACTUATED) && solid[blockId[i]];
  for (let i = 0; i < flags.length; i++) if (active(i)) tileCounts[blockId[i]] = (tileCounts[blockId[i]] ?? 0) + 1;
  const support = new Int32Array(height + 1);
  for (let x = 0; x < width; x++) {
    const start = x * height;
    const limit = Math.min(height, Math.floor(header.worldSurface) + 96);
    const waterLimit =
      x < 380 || x > width - 380 ? (header.worldSurface + header.rockLayer) / 2 + 40 : header.worldSurface + 12;
    for (let y = 0; y < Math.min(height, limit + 70); y++)
      support[y + 1] = support[y] + (ground(start + y) ? 1 : 0);
    // Ignore treetops and thin floating islands when the map has a mainland.
    for (let y = 0; y < limit; y++) {
      if (!ground(start + y)) continue;
      if (!header.skyblockWorld && support[Math.min(height, y + 70)] - support[Math.min(height, y + 34)] < 18)
        continue;
      surfaceProfile[x] = y;
      break;
    }
    for (let y = 0; y < Math.min(height, waterLimit); y++) {
      const i = start + y;
      if (ground(i)) break;
      if (!t.liquidAmount[i]) continue;
      if (y > 0 && !t.wallId[i - 1] && t.liquidType[i] === 1) waterline[x] = y;
      break;
    }
  }
  const surfaceBiomes = [];
  for (let x = 0; x < width; x += 24) {
    const end = Math.min(width, x + 24);
    const scores = {},
      evidence = {};
    for (let column = x; column < end; column++) {
      const top = surfaceProfile[column];
      if (top === null) continue;
      for (let y = top; y < Math.min(height, top + 16); y++) {
        const i = column * height + y,
          id = blockId[i],
          key = labels[id],
          name = biome[id];
        if (!active(i) || !name) continue;
        scores[name] = (scores[name] ?? 0) + 1;
        evidence[key] = (evidence[key] ?? 0) + 1;
      }
    }
    const name = Object.keys(scores).sort((a, b) => scores[b] - scores[a])[0] ?? "unknown";
    if (surfaceBiomes.at(-1)?.biome !== name) surfaceBiomes.push({ biome: name, minX: x, tileEvidence: {} });
    const band = surfaceBiomes.at(-1);
    band.maxX = end - 1;
    for (const [key, count] of Object.entries(evidence))
      band.tileEvidence[key] = (band.tileEvidence[key] ?? 0) + count;
  }
  return { tileCounts, surfaceProfile, surfaceBiomes, waterBodies: waterBodies(t, waterline, header, ground) };
}

function waterBodies(t, waterline, header, ground) {
  const { width, height, liquidType, liquidAmount } = t;
  const seen = new Uint8Array(width * height),
    result = [];
  const water = (i) => liquidType[i] === 1 && liquidAmount[i] && !ground(i);
  for (let col = 0; col < width; col++) {
    const start = col * height + waterline[col];
    if (waterline[col] < 0 || seen[start]) continue;
    const queue = [],
      exposed = [];
    function add(i) {
      if (!seen[i] && water(i)) {
        seen[i] = 1;
        queue.push(i);
      }
    }
    add(start);
    let minX = width,
      minY = height,
      maxX = 0,
      maxY = 0,
      volume = 0,
      sx = 0,
      sy = 0,
      distance = Infinity,
      horizontal = Infinity;
    for (let n = 0; n < queue.length; n++) {
      const i = queue[n],
        x = Math.floor(i / height),
        y = i % height,
        amount = liquidAmount[i];
      if (waterline[x] === y) exposed.push(x);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      volume += amount;
      sx += x * amount;
      sy += y * amount;
      const dx = x - header.spawnTileX,
        dy = y - header.spawnTileY;
      distance = Math.min(distance, dx * dx + dy * dy);
      horizontal = Math.min(horizontal, Math.abs(dx));
      if (x > 0) add(i - height);
      if (x + 1 < width) add(i + height);
      if (y > 0) add(i - 1);
      if (y + 1 < height) add(i + 1);
    }
    if (exposed.length < 8 || volume < 80 * 255) continue;
    exposed.sort((a, b) => a - b);
    let first = 0,
      best = 0,
      span = 0;
    for (let k = 0; k < exposed.length; k++) {
      if (k && exposed[k] !== exposed[k - 1] + 1) first = k;
      if (Math.abs(waterline[exposed[k]] - waterline[exposed[first]]) > 3) first = k;
      if (k - first + 1 > span) {
        best = first;
        span = k - first + 1;
      }
    }
    if (span < 8) continue;
    let depth = 0,
      fill = 0;
    for (const x of exposed.slice(best, best + span)) {
      let y = waterline[x];
      while (y < height && water(x * height + y)) fill += liquidAmount[x * height + y++];
      depth = Math.max(depth, y - waterline[x]);
    }
    if (depth < 4 || fill < 80 * 255) continue;
    result.push({
      kind: minX === 0 || maxX === width - 1 ? "ocean" : "lake",
      bounds: { minX, minY, maxX, maxY },
      openSurfaceWidthTiles: span,
      maxDepthTiles: depth,
      surfaceY: waterline[exposed[best + Math.floor(span / 2)]],
      areaTiles: queue.length,
      volumeTiles: Math.round((volume / 255) * 100) / 100,
      center: { x: Math.round(sx / volume), y: Math.round(sy / volume) },
      distanceToSpawnTiles: Math.round(Math.sqrt(distance) * 100) / 100,
      horizontalDistanceToSpawnTiles: horizontal,
    });
  }
  return result.sort((a, b) => a.distanceToSpawnTiles - b.distanceToSpawnTiles);
}
