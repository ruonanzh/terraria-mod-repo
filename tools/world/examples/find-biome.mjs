// Sample tile counts in vertical bands to estimate a biome location.
export function findBiome(world, {
  tileNames = ["SnowBlock", "IceBlock"],
  minY = Math.floor(world.surface),
  maxY = Math.floor(world.rockLayer),
  bandWidth = 64,
  step = 4,
  limit = 5,
} = {}) {
  if (![minY, maxY, bandWidth, step, limit].every(Number.isSafeInteger) ||
      minY < 0 || maxY < minY || maxY >= world.height || bandWidth < 1 || step < 1 || limit < 1)
    throw new RangeError("INVALID_BIOME_QUERY: Check depth bounds, bandWidth, step and limit.");
  const names = new Map();
  for (const name of tileNames) {
    if (!Object.hasOwn(world.tileIds, name)) throw new Error(`INVALID_TILE: Unknown vanilla tile: ${name}`);
    names.set(world.tileIds[name], name);
  }

  const bands = [];
  for (let minX = 0; minX < world.width; minX += bandWidth) {
    const maxX = Math.min(minX + bandWidth, world.width) - 1;
    const counts = Object.fromEntries(Array.from(names.values(), (name) => [name, 0]));
    let samples = 0;
    let matchingSamples = 0;
    for (let x = minX; x <= maxX; x += step) {
      for (let y = minY; y <= maxY; y += step) {
        samples++;
        const name = names.get(world.getTile(x, y).blockId);
        if (name === undefined) continue;
        counts[name]++;
        matchingSamples++;
      }
    }
    if (matchingSamples > 0)
      bands.push({ minX, maxX, counts, matchingSamples, samples });
  }
  bands.sort((a, b) => (b.matchingSamples / b.samples) - (a.matchingSamples / a.samples)
    || b.matchingSamples - a.matchingSamples || a.minX - b.minX);
  return {
    tileNames, minY, maxY, bandWidth, step,
    matches: bands.length, results: bands.slice(0, limit),
  };
}

if (import.meta.main) {
  const [, , path, ...tileNames] = process.argv;
  if (!path) throw new Error("USAGE: node find-biome.mjs <world> [tileName ...]");
  const { loadWorld } = await import("../../../tools/world/world.mjs");
  const options = { tileNames: tileNames.length ? tileNames : undefined };
  console.log(JSON.stringify(findBiome(await loadWorld(path), options)));
}
