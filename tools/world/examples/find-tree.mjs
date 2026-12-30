// Rank vertical runs of tree tiles by distance from spawn. Several runs can belong to one tree.
export function findTree(world, {
  tileNames = ["Trees", "PalmTree"],
  minHeight = 4,
  maxY = Math.floor(world.surface),
  limit = 5,
} = {}) {
  if (!Number.isSafeInteger(minHeight) || minHeight < 1 ||
      !Number.isSafeInteger(maxY) || maxY < 0 || maxY >= world.height ||
      !Number.isSafeInteger(limit) || limit < 1)
    throw new RangeError("INVALID_TREE_QUERY: Check minHeight, maxY and limit.");
  const names = new Map();
  for (const name of tileNames) {
    if (!Object.hasOwn(world.tileIds, name)) throw new Error(`INVALID_TILE: Unknown vanilla tile: ${name}`);
    names.set(world.tileIds[name], name);
  }

  let matches = 0;
  const results = [];
  for (let x = 0; x < world.width; x++) {
    for (let y = 0; y <= maxY; y++) {
      const id = world.getTile(x, y).blockId;
      if (!names.has(id)) continue;
      const top = y;
      while (y < maxY && world.getTile(x, y + 1).blockId === id) y++;
      const height = y - top + 1;
      if (height < minHeight) continue;
      matches++;
      const distanceToSpawnTiles = Math.hypot(x - world.spawn.x, y - world.spawn.y);
      if (results.length === limit && distanceToSpawnTiles >= results.at(-1).distanceToSpawnTiles) continue;
      results.push({ x, top, bottom: y, height, tile: names.get(id), distanceToSpawnTiles });
      results.sort((a, b) => a.distanceToSpawnTiles - b.distanceToSpawnTiles);
      if (results.length > limit) results.pop();
    }
  }
  return { tileNames, minHeight, maxY, matches, results };
}

if (import.meta.main) {
  const [, , path, tileName, minHeight] = process.argv;
  if (!path || process.argv.length > 5)
    throw new Error("USAGE: node find-tree.mjs <world> [tileName] [minHeight]");
  const { loadWorld } = await import("../../../tools/world/world.mjs");
  const options = {
    tileNames: tileName === undefined ? undefined : [tileName],
    minHeight: minHeight === undefined ? undefined : Number(minHeight),
  };
  console.log(JSON.stringify(findTree(await loadWorld(path), options)));
}
