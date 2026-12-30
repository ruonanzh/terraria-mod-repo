// Find empty, dry rectangles. Check the surrounding terrain for openings to the surface.
export function findCave(world, {
  width = 8,
  height = 5,
  minY = Math.floor(world.surface),
  maxY = Math.floor(world.rockLayer),
  limit = 5,
} = {}) {
  if (![width, height, minY, maxY, limit].every(Number.isSafeInteger) ||
      width < 1 || height < 1 || minY < 0 || maxY < minY || maxY >= world.height || limit < 1)
    throw new RangeError("INVALID_CAVE_QUERY: Check width, height, depth bounds and limit.");

  let matches = 0;
  const results = [];
  const dryWidths = new Uint32Array(maxY - minY + 1);
  for (let right = 0; right < world.width; right++) {
    let consecutiveRows = 0;
    for (let bottom = minY; bottom <= maxY; bottom++) {
      const row = bottom - minY;
      const tile = world.getTile(right, bottom);
      const dry = tile.blockId === undefined && !tile.liquidAmount;
      dryWidths[row] = dry ? dryWidths[row] + 1 : 0;
      consecutiveRows = dryWidths[row] >= width ? consecutiveRows + 1 : 0;
      if (consecutiveRows < height) continue;
      matches++;
      const dx = right - (width - 1) / 2 - world.spawn.x;
      const dy = bottom - (height - 1) / 2 - world.spawn.y;
      const distanceSquared = dx * dx + dy * dy;
      if (results.length === limit && distanceSquared >= results.at(-1).distanceSquared) continue;
      results.push({ x: right - width + 1, y: bottom - height + 1, distanceSquared });
      results.sort((a, b) => a.distanceSquared - b.distanceSquared);
      if (results.length > limit) results.pop();
    }
  }
  return {
    width, height, minY, maxY, matches,
    results: results.map(({ x, y, distanceSquared }) => ({ x, y, distanceToSpawnTiles: Math.sqrt(distanceSquared) })),
  };
}

if (import.meta.main) {
  const [, , path, width, height, minY, maxY] = process.argv;
  if (!path || process.argv.length > 7)
    throw new Error("USAGE: node find-cave.mjs <world> [width] [height] [minY] [maxY]");
  const { loadWorld } = await import("../../../tools/world/world.mjs");
  const options = Object.fromEntries(
    Object.entries({ width, height, minY, maxY })
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, Number(value)]),
  );
  console.log(JSON.stringify(findCave(await loadWorld(path), options)));
}
