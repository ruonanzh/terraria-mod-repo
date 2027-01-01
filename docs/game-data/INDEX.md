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
| [tile-objects.json](tile-objects.json) | Placement data for tiles with TileObjectData, including styles, directions, frames, anchors and extra world records |
| [mechanisms.tsv](mechanisms.tsv) | Trap directions, timer intervals, wire connections and cooldowns |
| [statues.tsv](statues.tsv) | Statue effects, targets and cooldowns |
| [tracks.tsv](tracks.tsv) | Minecart track frames, connections, ends and booster directions |
| [terrain-frames.json](terrain-frames.json) | Texture variants for connected blocks, grass and walls, plus furniture drawing offsets |
| [walls.tsv](walls.tsv) | Background wall IDs, names and housing flags that affect NPC housing and enemy spawning |
| [ui.tsv](ui.tsv) | Interface controls, display states and texture keys |
| [environment.tsv](environment.tsv) | Background layers, sky, weather, liquids and effect textures |
| [asset-groups.tsv](asset-groups.tsv) | Texture prefixes and search terms |
| [asset-links.tsv](asset-links.tsv) | Related textures, including mounts and town NPC variants |
| [asset-frames.tsv](asset-frames.tsv) | Representative PNG rectangles and known vertical frame layouts |

The first rectangle is for comparison. It can start below an empty frame.
For vertical animations, `strideY` is the distance between frame starts. The visible frame can be shorter.
Blank fields indicate missing data. Check custom drawing code when needed.
Category names and shared textures can refer to several items.

## Interface and environment textures

Use `ui.tsv` to find the textures for a control and its states.
Use `environment.tsv` to find related layers and textures.

Background groups come from Terraria's `WorldGen.setBG`.

A texture can appear in several groups.
Use the exact resource key with `find_game_asset`.

Check the game code when the table lacks the requested information
or the drawing rules are unclear.

## Tile textures and placement

Use `tiles.tsv` for block IDs and `walls.tsv` for background wall IDs.
`solid` describes collision.
`frameImportant` tells you whether the world stores frame coordinates.

The `housing` field comes from `Main.wallHouse`.
Walls with `housing=true` can support NPC housing
and normally prevent enemy spawning.

For enemy spawn areas, use a suitable wall with
`housing=false` or leave the background open.

Example: Rope (213) has `frameImportant=false`.
Chest (21) has `frameImportant=true`.

For liquids, slopes and wires, see
[world file fields](../../tools/world/README.md#tile-fields).

`createTile` identifies the tile that an item places.
`placeStyle` identifies its placement style.

For tiles with TileObjectData, match the tile ID and style in `tile-objects.json`.
Choose a direction and use `frames[row][column]` for each tile.

The optional `record` field identifies a Chest, Sign or TileEntity entry in the world.
A frame layout alone does not create that entry.

Some tiles use custom drawing or connection rules.
A missing entry in `tile-objects.json` does not mean the texture is missing.

Example: planter boxes use tile ID 380 and styles 0 through 7.
Their main texture is `Images/Tiles_380`.
Terraria selects the horizontal frame from neighboring tiles.

## Mechanisms and wiring

Use `items.tsv` to find `createTile` and `placeStyle`.
Use `tile-objects.json` for the layout, supports and world records.

Some devices use special frame values or depend on nearby tiles.

### Mechanisms

Use [mechanisms.tsv](mechanisms.tsv) to select a variant.

- `intervalTicks` gives the time between timer signals.
- `cooldownTicks` gives the recovery time after activation.
- `frameX` and `frameY` identify the first tile in the layout.

Terraria runs at 60 ticks per second.
An empty field means that the table does not specify a value.

Example: a Spear Trap facing left uses `frameX=54` and `frameY=72`.

Choose a pressure plate for the intended trigger.

| Pressure plate | Trigger |
|---|---|
| Gray, Brown, Blue, Lihzahrd | Players |
| Yellow | NPCs and some projectiles |
| Red, Green | Players, NPCs and projectiles |
| Orange | Players. The plate breaks after activation. |

### Pumps

Use `Terraria/InletPump` (142) and `Terraria/OutletPump` (143)
in `tile-objects.json` for placement.

Both pumps occupy 2 × 2 tiles.
They need support under both columns.
Platforms can support pumps and let liquids pass through.

Each signal transfers liquid into available outlet cells.
A full outlet cannot receive more liquid.

### Statues

Use [statues.tsv](statues.tsv) to find the effect and possible targets.
Use the statue style in `tile-objects.json` for placement.

Spawn limits can prevent activation.
Statue enemies can have different drops from naturally spawned enemies.

### Minecart tracks

Use [tracks.tsv](tracks.tsv) to match the connections on both sides of a track.

- `Top` connects to the tile one row above.
- `Middle` connects to the same row.
- `Bottom` connects to the tile one row below.
- `None` indicates an end without a connection.

The `end` field identifies the end behavior.
The `boost` field identifies the direction of acceleration.

### Check other behavior

Use the game code when the tables do not cover the requested behavior.

| Behavior | Game code |
|---|---|
| Switches and timers | `Wiring.HitSwitch`, `Wiring.UpdateMech` |
| Device activation | `Wiring.HitWireSingle` |
| Wire connections | `Wiring.HitWire` |
| Liquid transfer | `Wiring.XferWater` |
| Logic gates | `Wiring.CheckLogicGate` |
| Pressure plates | `Collision.SwitchTiles` |
| Chest collection | `Wiring.Hopper` |
| Statue limits | `NPC.MechSpawn`, `Item.MechSpawn` |
| Track connections | `Minecart.FrameTrack` |
| Track switches | `Minecart.FlipSwitchTrack` |

Example: check how a chest collects nearby drops.

`inspect_game_code`

```json
{
  "source": "vanilla",
  "action": "search",
  "target": "void Hopper(",
  "context": 35
}
```

## Update the tables

With the game directory configured, run `node scripts/export-game-tables.mjs` from the workspace root.
Use `node scripts/export-game-tables.mjs --check` to compare a fresh export with the published tables.
The exporter reads the local game assembly and textures. Keep the original files local.
Review the group names, alternate texture links, map legend and name overrides when updating the game version.
Review mechanism and statue behavior in `Terraria.Wiring`.
Check track frames in `Terraria.Minecart` when the game version changes.
