# Terraria world files

## Read a world

Run the examples from the workspace root. Supply a `.wld` file or a directory that contains `world.wld`.
The four queries leave the file unchanged.

```sh
node tools/world/examples/find-tree.mjs "<world_path>"
node tools/world/examples/find-cave.mjs "<world_path>" 8 5
node tools/world/examples/find-biome.mjs "<world_path>" SnowBlock IceBlock
node tools/world/examples/inspect-area.mjs "<world_path>" 2000 100 32 16
```

The examples measure tree segments, dry rectangles, tile concentrations and the contents of a region.
An empty rectangle can be open to the sky. Tile counts alone do not establish biome activation.

Use `loadWorld(path)` from [world.mjs](world.mjs) to query a map in JavaScript.
Coordinates start at zero and increase to the right and down.
The result includes `spawn`, `getTile(x, y)`, `chests`, `signs`, `tileEntities` and the ID tables.

## Edit a project copy

Use [open and save](edit.mjs) with `your_mods/<project>/worlds/<id>/project.world.json`.
The version 1 manifest points to `working/world.wld` through `working.wld`.
Only the working file changes. Each save rereads the encoded file before replacing the working copy.
The same world can be edited and saved again. Saving does not start Terraria.

Adapt [the furniture example](examples/place-furniture.mjs) in the project's `.preview/` directory.
The example places two chairs facing a table. It needs five solid floor tiles with two clear rows above them.
The last arguments are the left tile X and floor Y.

```sh
node tools/world/examples/place-furniture.mjs "<world_manifest>" 2000 250
```

`world.wld.worldTiles.tiles.getTile(x, y)` returns a copy. `setTile(x, y, tile)` replaces the whole cell.
Retain the layers you need. Clear old frame coordinates when replacing a framed tile with a plain block.
An absent `blockId` means air. ID zero means Dirt.

Use the [placement data](../../docs/game-data/INDEX.md) for styles, frames and records.
The world stores the records in `world.wld.chests.chests`, `world.wld.signs.signs` and `world.wld.tileEntities.entities`.
Use the top-left tile of the object for its record position.
For a standard chest, use 40 slots and fill empty slots with `null`.
