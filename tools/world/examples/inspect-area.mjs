// Count blocks, walls and liquids in a rectangle. The coordinates mark its top left.
import { readFileSync } from "node:fs";

const wallTable = readFileSync(new URL("../../../docs/game-data/walls.tsv", import.meta.url), "utf8");
const wallById = new Map(wallTable.trimEnd().split(/\r?\n/).slice(1).map(row => {
  const [id, name, , , housing] = row.split("\t");
  return [Number(id), { name, housing: housing === "true" }];
}));
const liquidNames = [null, "Water", "Lava", "Honey", "Shimmer"];

export function inspectArea(world, {
  x = Math.max(0, world.spawn.x - 12),
  y = Math.max(0, world.spawn.y - 12),
  width = Math.min(24, world.width - x),
  height = Math.min(24, world.height - y),
  limit = 10,
} = {}) {
  if (![x, y, width, height, limit].every(Number.isSafeInteger) ||
      x < 0 || y < 0 || width < 1 || height < 1 ||
      x + width > world.width || y + height > world.height || limit < 1)
    throw new RangeError("INVALID_AREA_QUERY: Use a rectangle within the world and a positive limit.");

  const blocks = new Map();
  const walls = new Map();
  const liquids = new Map();
  let emptyTiles = 0;
  for (let tileX = x; tileX < x + width; tileX++) {
    for (let tileY = y; tileY < y + height; tileY++) {
      const tile = world.getTile(tileX, tileY);
      if (tile.blockId === undefined) emptyTiles++;
      else blocks.set(tile.blockId, (blocks.get(tile.blockId) ?? 0) + 1);
      if (tile.wallId) walls.set(tile.wallId, (walls.get(tile.wallId) ?? 0) + 1);
      if (tile.liquidAmount) {
        const type = tile.liquidType;
        const liquid = liquids.get(type) ?? { type, name: liquidNames[type] ?? null, cells: 0, amount: 0 };
        liquid.cells++;
        liquid.amount += tile.liquidAmount;
        liquids.set(type, liquid);
      }
    }
  }
  const nameById = new Map(Object.entries(world.tileIds).map(([name, id]) => [id, name]));
  return {
    bounds: { minX: x, maxX: x + width - 1, minY: y, maxY: y + height - 1 },
    emptyTiles,
    distinctBlockIds: blocks.size,
    blocks: mostCommon(blocks, limit).map(([id, count]) => ({ id, name: nameById.get(id) ?? null, count })),
    distinctWallIds: walls.size,
    walls: mostCommon(walls, limit).map(([id, count]) => ({
      id,
      name: wallById.get(id)?.name ?? null,
      housing: wallById.get(id)?.housing ?? null,
      count,
    })),
    liquids: Array.from(liquids.values()).sort((a, b) => a.type - b.type),
  };
}

function mostCommon(counts, limit) {
  return Array.from(counts.entries()).sort(([aId, aCount], [bId, bCount]) => bCount - aCount || aId - bId)
    .slice(0, limit);
}

if (import.meta.main) {
  const [, , path, ...rectangle] = process.argv;
  if (!path || ![0, 4].includes(rectangle.length))
    throw new Error("USAGE: node inspect-area.mjs <world> [x y width height]");
  const { loadWorld } = await import("../../../tools/world/world.mjs");
  const [x, y, width, height] = rectangle.map(Number);
  console.log(JSON.stringify(inspectArea(await loadWorld(path), { x, y, width, height })));
}
