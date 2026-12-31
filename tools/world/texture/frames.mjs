import data from "../../../docs/game-data/terrain-frames.json" with { type: "json" };

// The table is sampled by GameTables/TerrainFrames.cs. The first neighbor
// is the least significant digit. Each entry holds three texture variants.
const around = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];
const sides = [
  [0, -1],
  [-1, 0],
  [1, 0],
  [0, 1],
];
const patterns = data.patterns.map((p) => ({ ...p, index: Buffer.from(p.index, "base64") }));
const truncates = new Set(data.truncatesWalls);

// Same deterministic choice as tModManager's variantAt. The game uses RNG.
export const variantAt = (x, y) => (((x * 73856093) ^ (y * 19349663)) >>> 0) % 3;

export function frameChoices(kind, id, x, y, at) {
  const p = patterns[data[kind][id]];
  if (!p) return;
  const wall = kind === "walls";
  const soil = data.soils[id] ?? id;
  let code = 0,
    multiplier = 1;
  for (const [dx, dy] of wall ? sides : around) {
    const cell = at(x + dx, y + dy);
    if (!cell) return; // Keep the renderer's fallback at world edges.
    let digit;
    if (wall) {
      digit = Number(!cell.invisibleWall && (!!cell.wallId || truncates.has(cell.blockId)));
    } else {
      const other = cell.actuated || cell.invisibleBlock ? undefined : cell.blockId;
      // Digits for a grass/soil pair are empty, soil and grass. A single
      // material instead uses a bit per neighbor.
      if (p.radix === 2) digit = Number(other === id);
      else if (other === soil) digit = 1;
      else digit = data.soils[other] === soil && (id === soil || other === id) ? 2 : 0;
    }
    code += digit * multiplier;
    multiplier *= p.radix;
  }
  code += ((x % p.width) + (y % p.height) * p.width) * multiplier;
  return p.variants[p.index[code]];
}
