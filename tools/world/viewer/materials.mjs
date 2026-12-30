import tileLabels from "../../../docs/game-data/tiles.tsv";
import wallLabels from "../../../docs/game-data/walls.tsv";

const list = (labels) => labels.flatMap((label, id) => label ? [[id, ...label]] : []);

export const materials = {
  tile: list(tileLabels),
  wall: list(wallLabels),
  liquid: [[1, "Water", "\u6c34"], [2, "Lava", "\u7194\u5ca9"], [3, "Honey", "\u8702\u871c"], [4, "Shimmer", "\u5fae\u5149"]],
};

export const rules = {
  tiles: new Set(materials.tile.map(([id]) => id)),
  walls: new Set(materials.wall.map(([id]) => id)),
};
