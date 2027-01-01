---
name: world-edit
description: Inspect and edit project worlds with JavaScript. Use for World Editor selections, terrain, buildings, furniture, mechanisms and minecart tracks.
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

For standard platforms, use `frameY` from the selected style in
[tile-objects.json](../../../docs/game-data/tile-objects.json).
Terraria updates `frameX` to match adjacent tiles.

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

## Mechanisms and wiring

Choose the devices that produce the effect the player wants.
Check how to place each device, what activates it and what it does.

Use the [game data](../../../docs/game-data/INDEX.md#mechanisms-and-wiring) for placement and behavior.

- [Mechanisms](../../../docs/game-data/mechanisms.tsv) for trap directions, timers and cooldowns.
- [Statues](../../../docs/game-data/statues.tsv) for statue effects and cooldowns.
- [Minecart tracks](../../../docs/game-data/tracks.tsv) for track shapes and connections.

Some devices need a world record or a connection to another device.
Check existing connections when you change the surrounding area.

Use [Game Inspector](../game-inspector/SKILL.md) when the tables do not explain the behavior you need.

### Connect devices

Wire colors are independent layers.

A switch can also activate devices on the same wire.
To control a timer independently, use one wire color from the
switch to the timer and another from the timer to the devices.

Example: connect two points with red wire on the same row.
The following examples reuse this function.

```js
function wireRow(left, right, y) {
  for (let x = left; x <= right; x++) {
    const tile = tiles.getTile(x, y);
    tiles.setTile(x, y, { ...tile, wireRed: true });
  }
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

### Traps and timers

A timer sends signals at a fixed interval.
A device can ignore signals during its cooldown.
Terraria resets timers to the off state when it loads a world.

Example: connect an existing Lever to a 1 Second Timer and a Spear Trap that fires to the right.
The floor is at Y = `250`.

```js
tiles.setTile(2004, 249, {
  blockId: 144, frameX: 0, frameY: 0
});

tiles.setTile(2008, 249, {
  blockId: 137, frameX: 72, frameY: 72
});

wireRow(2000, 2008, 249);
```

The timer sends a signal every 60 ticks.
The trap has a 90-tick cooldown.
In this example, it fires every 120 ticks.

Example: use a Gray Pressure Plate to activate a Dart Trap when a player steps on the plate.

```js
tiles.setTile(2012, 249, {
  blockId: 135, frameX: 0, frameY: 36
});

tiles.setTile(2018, 249, {
  blockId: 137, frameX: 0, frameY: 0
});

wireRow(2012, 2018, 249);
```

### Pumps

Connect an Inlet Pump and an Outlet Pump to the same wire.
Use a timer for continuous transfer.

Place the inlet near the bottom of the source pool.
Place the outlet near the top of the destination tank.
Water cannot enter an outlet cell that is already full.

Example: support an Outlet Pump with two wooden platforms.
Water passes through the platforms into the tank below.

Use the [furniture layout](#place-furniture) for the pump.
This example uses an empty tank with a blue wire
in the right wall at X = `2133`.

```js
import { readFileSync } from "node:fs";

const objects = JSON.parse(
  readFileSync("docs/game-data/tile-objects.json", "utf8")
);

const pump = objects["Terraria/OutletPump"];
const layout = pump.styles.find(s => s.style === 0);

layout.frames.forEach((row, dy) => {
  row.forEach(([frameX, frameY], dx) => {
    tiles.setTile(2131 + dx, 224 + dy, {
      blockId: pump.id,
      frameX,
      frameY,
      wireBlue: dy === 0
    });
  });
});

tiles.setTile(2131, 226, {
  blockId: 19, frameX: 36, frameY: 0
});

tiles.setTile(2132, 226, {
  blockId: 19, frameX: 72, frameY: 0
});
```

The platform frames in this example match the glass wall
on the right and the open space on the left.

### Statues and chests

Find the statue and its effect in [statues.tsv](../../../docs/game-data/statues.tsv).
Follow [Place furniture](#place-furniture) to place the statue or chest.

Example: connect a timer to the Heart Statue from the placement example.

```js
tiles.setTile(2022, 249, {
  blockId: 144, frameX: 0, frameY: 0
});

wireRow(2022, 2026, 249);
```

The Heart Statue has a 600-tick cooldown.
Nearby hearts can prevent it from producing another heart.

Example: connect a timer to an existing Chest to collect nearby drops.

```js
tiles.setTile(2032, 249, {
  blockId: 144, frameX: 0, frameY: 0
});

wireRow(2032, 2036, 249);
```

Use an unlocked chest with free inventory space.

### Logic sensors

Example: place a Logic Sensor (Player Above) and add its TileEntity.

```js
const entities = world.wld.tileEntities.entities;

tiles.setTile(x, y, {
  blockId: 423,
  frameX: 0,
  frameY: 36,
  wireRed: true
});

entities.push({
  type: 2,
  id: entities.reduce((n, e) => Math.max(n, e.id + 1), 0),
  position: { x, y },
  logicCheck: 3,
  on: false
});
```

### Minecart tracks

Choose a frame that connects to the neighboring tracks.
Use the [track fields](../../../tools/world/README.md#minecart-tracks) for the main and alternate routes.

Example: build a short horizontal track with a right-facing booster and a pressure plate track.

```js
const frames = [2, 30, 21, 1, 3];

for (const [i, frameX] of frames.entries()) {
  tiles.setTile(2044 + i, 249, {
    blockId: 314,
    frameX,
    frameY: -1,
    wireRed: frameX === 21
  });
}
```

Connect the red wire to the device that the minecart should activate.

Example: add a switch between a horizontal route and an uphill route.
The connecting tracks are already in place.

```js
tiles.setTile(x, y, {
  blockId: 314,
  frameX: 1,
  frameY: 6,
  wireRed: true
});
```

A wire signal exchanges the two routes.

## Place furniture

Use `createTile` and `placeStyle` in [items.tsv](../../../docs/game-data/items.tsv)
to find the tile and style.

For tiles with TileObjectData, use [tile-objects.json](../../../docs/game-data/tile-objects.json).
Check the direction and supports.
Use the frame coordinates in `frames[row][column]` directly.
They already include the style and direction offsets.

For traps and tracks, see [mechanisms and wiring](#mechanisms-and-wiring).

Example: place a Heart Statue facing left.
Use the same method for other furniture with TileObjectData.
The floor is at Y = `250`.

```js
import { readFileSync } from "node:fs";

const objects = JSON.parse(
  readFileSync("docs/game-data/tile-objects.json", "utf8")
);

const object = objects["Terraria/Statues"];
const layout = object.styles.find(
  s => s.style === 37 && s.direction === "PlaceLeft"
);

const left = 2026;
const top = 250 - layout.height;

layout.frames.forEach((row, dy) => {
  row.forEach(([frameX, frameY], dx) => {
    const x = left + dx;
    const y = top + dy;
    const tile = tiles.getTile(x, y);

    tiles.setTile(x, y, {
      ...tile,
      blockId: object.id,
      frameX,
      frameY
    });
  });
});
```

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
