---
name: world-edit
description: Inspect and edit project worlds with JavaScript. Use for World Editor selections, terrain, buildings and furniture.
---

# World editing

For a new world or seed search, follow [world generation](../world-generation/SKILL.md).

## Choose the world

Use the manifest and rectangle from the World Editor when supplied.
If several worlds match, ask which one to edit. Keep the same ID for revisions.
Read the latest working world. Answer questions without saving.
For a new design or a change to an agreed design, follow [mod creation](../mod-creator/SKILL.md).

Selection coordinates start at the top left. They increase right and down from zero.
Use the center of a region for `view_world`.

## View the world

Example: view the whole map.

`view_world`

```json
{"world":"your_mods/<project>/worlds/<world_id>/project.world.json"}
```

Example: inspect a building with game textures.

`view_world`

```json
{"world":"your_mods/<project>/worlds/<world_id>/project.world.json","mode":"texture","x":2100,"y":250,"width":100,"height":60}
```

## Edit with JavaScript

Keep scripts in the project's `.preview/`. Run them from the workspace root.
Use [open and save](../../../tools/world/README.md#edit-a-project-copy).
Check the [world file fields](../../../tools/world/README.md#tile-fields)
when editing tiles, walls, liquids or wiring.

Adapt the examples to the request.

Example: replace a plain block with Silver Ore and keep its other layers.

```js
import { open, save } from "../../../tools/world/edit.mjs";

const [manifest, x, y] = process.argv.slice(2);
const world = await open(manifest);
const tiles = world.wld.worldTiles.tiles;
const tile = tiles.getTile(Number(x), Number(y));
tiles.setTile(Number(x), Number(y), { ...tile, blockId: 9, frameX: 0, frameY: 0 });
await save(world);
```

`getTile` returns a copy. `setTile` replaces the whole cell.
Keep the layers you need.

Check `frameImportant` in [tiles.tsv](../../../docs/game-data/tiles.tsv).
For tiles with `frameImportant=false`, leave `frameX` and `frameY` at zero.

Example: add a rope to an empty cell.

```js
const tile = tiles.getTile(x, y);
tiles.setTile(x, y, { ...tile, blockId: 213 });
```

## Background walls

Choose a background wall for the intended gameplay.
Check `housing` in [walls.tsv](../../../docs/game-data/walls.tsv).
Housing walls normally prevent enemy spawning.

Example: add a wooden wall inside an NPC house.

```js
const tile = tiles.getTile(x, y);
tiles.setTile(x, y, { ...tile, wallId: 4 });
```

Example: add a natural stone wall in an underground enemy spawn area.

```js
const tile = tiles.getTile(x, y);
tiles.setTile(x, y, { ...tile, wallId: 215 });
```

Example: remove the background wall and keep the other layers.

```js
const tile = tiles.getTile(x, y);

tiles.setTile(x, y, {
  ...tile,
  wallId: 0,
  wallColor: 0,
  invisibleWall: false,
  fullBrightWall: false
});
```

For other enemy spawn conditions, check `NPC.Spawner.FindSpawnTile`.

`inspect_game_code`

```json
{
  "source": "vanilla",
  "action": "search",
  "target": "bool FindSpawnTile(",
  "context": 30
}
```

## Liquids

World file liquid IDs differ from Terraria's runtime liquid IDs.
Use the [world file values](../../../tools/world/README.md#liquids).

Example: fill an empty cell with lava.

```js
const tile = tiles.getTile(x, y);

tiles.setTile(x, y, {
  ...tile,
  liquidType: 2,
  liquidAmount: 255
});
```

Example: drain a cell and keep its other layers.

```js
const tile = tiles.getTile(x, y);

tiles.setTile(x, y, {
  ...tile,
  liquidType: 0,
  liquidAmount: 0
});
```

Example: check the saved liquid in a two-tile-wide pit.

```sh
node tools/world/examples/inspect-area.mjs \
  "<world.wld>" 2096 783 2 2
```

Check the liquid name and cell count in the result.

## Wiring

Wire colors are independent layers.
An actuator can change a block between its active and inactive states.

Example: connect two points with red wire on the same row.

```js
for (let x = left; x <= right; x++) {
  const tile = tiles.getTile(x, y);
  tiles.setTile(x, y, { ...tile, wireRed: true });
}
```

Example: add an actuator to an existing stone block.

```js
const tile = tiles.getTile(x, y);

tiles.setTile(x, y, {
  ...tile,
  actuator: true,
  actuated: false,
  wireRed: true
});
```

## Place furniture

Match `createTile` and `placeStyle` in [items.tsv](../../../docs/game-data/items.tsv)
with the ID and style in [tile-objects.json](../../../docs/game-data/tile-objects.json).
Check direction, supports and `frames[row][column]`.

Example: place a table between two chairs that face each other.
Here `2000` is the leftmost tile's X coordinate. The floor is at Y = `250`.
The example assumes five solid floor tiles with two empty rows above them.
Adapt [the furniture script](../../../tools/world/examples/place-furniture.mjs) for other layouts.

```sh
node tools/world/examples/place-furniture.mjs "<world_manifest>" 2000 250
```

Check `record` for a Chest, Sign or TileEntity. Use the top-left tile position.
Move or remove the record with its furniture.
These examples assume the tiles are in place. Use them before saving.

Example: put 50 torches in a new chest.

```js
const items = Array(40).fill(null);
items[0] = { id: 8, stack: 50, prefix: 0 };
world.wld.chests.chests.push({ position: { x, y }, items });
```

Example: add sign text in the player's language.

```js
world.wld.signs.signs.push({ position: { x, y }, text: "Welcome to the lake" });
```

Example: display an Iron Broadsword. Choose items with `deprecated=false`.

```js
import { readFileSync } from "node:fs";
const objects = JSON.parse(readFileSync("docs/game-data/tile-objects.json", "utf8"));
const entities = world.wld.tileEntities.entities;
entities.push({
  type: objects["Terraria/WeaponsRack2"].record.type,
  id: entities.reduce((next, e) => Math.max(next, e.id + 1), 0),
  position: { x, y },
  item: { id: 4, stack: 1, prefix: 0 }
});
```

## Check and deliver

Check the saved world against the request.
Use [area inspection](../../../tools/world/README.md#read-a-world)
for block, wall and liquid counts.

Example: check the background walls in an enemy spawn area.

```sh
node tools/world/examples/inspect-area.mjs \
  "<world.wld>" 2011 714 22 6
```

Check the returned wall names and housing flags.

Liquids can flow and unsupported sand can fall when Terraria loads the world.
Explain these effects when relevant.

Example: check one finished world.

`validate_mod`

```json
{"modDir":"your_mods/<project>","world":"your_mods/<project>/worlds/<world_id>/project.world.json"}
```

Example: review the lighting and save a building preview.

`view_world`

```json
{"world":"your_mods/<project>/worlds/<world_id>/project.world.json","mode":"texture","fullBright":false,"x":2100,"y":250,"width":120,"height":80,"out":"your_mods/<project>/.preview/castle_v1.png"}
```

Use a map for terrain. Texture previews use static sprites and approximate lighting.
Follow [world delivery](../how-to-speak/SKILL.md#deliver-a-world).
For an installation request, follow [world installation](../mod-installer/SKILL.md#worlds).
