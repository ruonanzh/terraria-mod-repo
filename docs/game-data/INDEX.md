# Terraria game data

See [the manifest](manifest.json) for the Terraria version and Steam build.
Use the tables to find names and related textures. Use `find_game_asset` to check which files exist in the installed game.

| Table | Contents |
|---|---|
| [items.tsv](items.tsv) | Item IDs, names, placement targets, styles, deprecation flags, projectiles, buffs and animation counts |
| [equipment.tsv](equipment.tsv) | Equipment slots and mount IDs |
| [mounts.tsv](mounts.tsv) | Mount layers, frame ranges and rider offsets |
| [npcs.tsv](npcs.tsv) | NPC types, boss flags and frame counts |
| [projectiles.tsv](projectiles.tsv) | Projectile names, AI styles and frame counts |
| [buffs.tsv](buffs.tsv) | Buff IDs and names |
| [music.tsv](music.tsv) | Track IDs, internal names and Music Box names where available |
| [sounds.tsv](sounds.tsv) | Sound names, resource keys and related variants |
| [tiles.tsv](tiles.tsv) | Tile IDs, names, solid flags and frame importance |
| [tile-objects.json](tile-objects.json) | Placement styles, directions, frames, anchors and extra world records |
| [terrain-frames.json](terrain-frames.json) | Texture variants for connected blocks, grass and walls, plus furniture drawing offsets |
| [walls.tsv](walls.tsv) | Wall IDs, names and housing flags |
| [asset-groups.tsv](asset-groups.tsv) | Texture prefixes and search terms |
| [asset-links.tsv](asset-links.tsv) | Related textures, including mounts and town NPC variants |
| [asset-frames.tsv](asset-frames.tsv) | Representative PNG rectangles and known vertical frame layouts |

The first rectangle is for comparison. It can start below an empty frame.
For vertical animations, `strideY` is the distance between frame starts. The visible frame can be shorter.
Blank fields indicate missing data. Check custom drawing code when needed.
Category names and shared textures can refer to several items.

For furniture, match the item's `createTile` and `placeStyle` with the tile ID and style.
Choose a direction and use `frames[row][column]` for each tile.
The optional `record` field identifies a Chest, Sign or TileEntity entry in the world.
A frame layout alone does not create that entry.

## Update the tables

With the game directory configured, run `node scripts/export-game-tables.mjs` from the workspace root.
Use `node scripts/export-game-tables.mjs --check` to compare a fresh export with the published tables.
The exporter reads the local game assembly and textures. Keep the original files local.
Review the group names, alternate texture links, map legend and name overrides when updating the game version.
