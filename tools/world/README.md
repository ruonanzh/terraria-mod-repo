# Terraria world files

## Generate and select a world

Run the CLI from the workspace root with a project under `your_mods/`.
It uses the installed Terraria dedicated server in an isolated directory.
It exits at the world list without hosting a game.

Generate two candidates with different random seeds.

```sh
node tools/world/generate.ts "your_mods/<project>" --count 2 --name "Twin"
```

Use a complete seed copied from Terraria. On build 27049944 this example creates a small Skyblock world.
The game applies the size, difficulty, evil and options in a complete seed.

```sh
node tools/world/generate.ts "your_mods/<project>" --seed "1.1.1.256.314159" --name "P32 Garden"
```

Each candidate in `.preview/candidates/` contains the save, `map.png` and `spawn.png`.
`snapshot.json` includes the requested seed, saved seed text, settings, spawn, tile counts and chest contents.
`survey.json` estimates ground height, surface biomes and open water bodies from the saved tiles.
Use the original seed and settings together to reproduce a candidate. They do not include later edits.

Select a candidate by its ID.

```sh
node tools/world/generate.ts "your_mods/<project>" --select "<candidate_id>"
```

Each selected world has a separate directory under `worlds/`, even when display names match.
Selecting the same ID again keeps the current edits.

## View a selected world

Open the returned `project.world.json` link in Pi Desktop.
Paint, erase, fill or sample one layer at a time. Undo and redo apply to the current draft.
Sending a selection saves the draft first. The message includes the manifest path and rectangle in tile coordinates.
After an external edit, use the refresh button to load it.

`view_world` renders a map or a texture preview offline. Texture lighting is approximate.
With `out`, the tool saves the larger PNG in the project and sends a thumbnail to chat.
The editor uses a text cache for worlds up to 64 MiB. This limit applies only to the editor preview.
Rebuild a missing or damaged cache from the working file with the following command.

```sh
node tools/world/view-cache.mjs "your_mods/<project>/worlds/<id>/project.world.json"
```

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

## Check and install a preset

Use [world editing](../../.pi/skills/world-edit/SKILL.md#check-and-deliver) to check the selected working file.
Validation reads the file offline. A missing record for a known container or tile entity can affect its use.
Warnings do not prevent installation.

For an approved installation, follow [world presets](../../.pi/skills/mod-installer/SKILL.md#world-presets).
The player creates a new save from the installed template in TerrariaModder.
