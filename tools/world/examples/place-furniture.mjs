// Run from the workspace root with the manifest path, left X and floor Y.
// To change the layout, adapt a copy in your_mods/<project>/.preview/.
// The floor is at floorY. The space above it is clear.
import { readFileSync } from "node:fs";
import { open, save } from "../../../tools/world/edit.mjs";

const [manifest, x, y] = process.argv.slice(2);
const world = await open(manifest);
const objects = JSON.parse(readFileSync("docs/game-data/tile-objects.json", "utf8"));
const tiles = world.wld.worldTiles.tiles;
const left = Number(x);
const floorY = Number(y);

const layout = [
  ["Terraria/Chairs", 0, "PlaceRight"],
  ["Terraria/Tables", 1, "None"],
  ["Terraria/Chairs", 4, "PlaceLeft"],
];

for (const [name, offset, direction] of layout) {
  const object = objects[name];
  const style = object.styles.find(s => s.style === 0 && s.direction === direction);
  const top = floorY - style.height;

  style.frames.forEach((row, dy) => {
    row.forEach(([frameX, frameY], dx) => {
      const tx = left + offset + dx;
      const ty = top + dy;
      const tile = tiles.getTile(tx, ty);
      tiles.setTile(tx, ty, { ...tile, blockId: object.id, frameX, frameY });
    });
  });
}

await save(world);
