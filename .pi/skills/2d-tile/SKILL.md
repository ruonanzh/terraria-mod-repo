---
name: 2d-tile
description: Replace furniture, terrain blocks, grass and background walls. Preview the result in a sample scene.
---

# Terraria tiles and furniture

Follow [2D art](../2d-art/SKILL.md) for approval and packaging.
For the inventory icon, see [item art](../2d-item/SKILL.md).

## Find the texture

For an item, look up `createTile` and `placeStyle` in [items.tsv](../../../docs/game-data/items.tsv).
For a tile, look up its ID in [tiles.tsv](../../../docs/game-data/tiles.tsv).

Use `Images/Tiles_<tile_id>` for the main tile texture.

Example: all eight planter box styles share `Images/Tiles_380`.
Daybloom Planter Box has item ID 3215 and style 0.

Example: extract the original planter box sheet.

`find_game_asset`

```json
{"action":"extract","key":"Images/Tiles_380"}
```

Example: inspect all planter box styles.

`preview_2d_asset`

```json
{"type":"image","source":"<tiles_380_png>"}
```

Example: inspect one planter box in the world.

`preview_2d_asset`

```json
{"type":"furniture","source":"<tiles_380_png>","itemId":3215}
```

## Choose what to change

For a complete recolor, use the original sheet.
Keep its dimensions and layout.

For a specific style or part, identify the pixels that belong to it.
Use [tile objects](../../../docs/game-data/tile-objects.json) for furniture with TileObjectData.
Use [terrain frames](../../../docs/game-data/terrain-frames.json) for connected terrain.

Some tiles use custom drawing or connection rules.
They can be absent from `tile-objects.json`.
Check the game code when the requested change depends on a rule that the tables do not explain.

For example, `Images/Tiles_59` has 16 columns and 15 rows.
Each tile uses 16 × 16 pixels at an 18-pixel stride.
For a Wooden Chair, `Images/Item_34` is the icon. Both directions occupy the top-left 36 × 40 region of `Images/Tiles_15`.
The two tile rows use 16 and 18 pixels.

Example: recolor both directions with a full-size mask that selects only the chair pixels.

`process_2d_asset`

```json
{"action":"recolor","source":"<tiles_15_png>","mask":"your_mods/walnut/.preview/chair_mask.png","mode":"gradient","gradient":["#211310","#603825","#B57C50"],"out":"your_mods/walnut/.preview/chairs_v1.png"}
```

Example: recolor the wooden parts of all eight planter box styles.

Use a full-size mask that selects the wood.
Keep the soil and plant details unchanged.

`process_2d_asset`

```json
{"action":"recolor","source":"<tiles_380_png>","mask":"<planter_body_mask_png>","mode":"gradient","gradient":["#263F72","#779BD3","#D8E7F7","#FFFFFF"],"out":"your_mods/porcelain/.preview/planters_v1.png"}
```

For a new pattern, draw it on the recolored surface.

Example: preview the finished planter box.

`preview_2d_asset`

```json
{"type":"furniture","source":"your_mods/porcelain/.preview/planters_v1.png","itemId":3215}
```

## Check custom drawing rules

Some tiles use custom drawing or connection rules.

If the requested change depends on these rules, use [Game Inspector](../game-inspector/SKILL.md).

Example: find how Terraria selects the connection frames for planter boxes. The tile ID is 380.

`inspect_game_code`

```json
{"action":"search","target":"if (type == 380)","context":3}
```

Check the matches in `WorldGen.cs`. Other game objects can use the same numeric ID.

Example: inspect the method that selects the planter box frame.

`inspect_game_api`

```json
{"action":"decompile","target":"Terraria.WorldGen","member":"TileFrameImportant","limit":450}
```

For planter boxes, Terraria selects `frameX` from the neighboring tiles.

| frameX | Connection |
|---|---|
| 0 | Right |
| 18 | Both sides |
| 36 | Left |
| 54 | Neither side |

For a complete recolor, preserve all four connections.

## Preview a replacement

Use `image` to compare complete sheets. Keep neighboring styles and gaps unchanged.

Example: inspect the original Hallowed Chair.

`preview_2d_asset`

```json
{"type":"furniture","source":"<tiles_15_png>","itemId":5718}
```

Example: preview the Wooden Chair after placement.

`preview_2d_asset`

```json
{"type":"furniture","source":"your_mods/walnut/pack/Content/Images/Tiles_15.png","itemId":34}
```

Example: select the Wooden Chair from a shared sheet in a draft.

`preview_2d_asset`

```json
{"type":"furniture","source":"your_mods/walnut/.preview/chairs_v1.png","itemId":34}
```

Example: check connected Stone Blocks.

`preview_2d_asset`

```json
{"type":"block","source":"your_mods/stone/pack/Content/Images/Tiles_1.png"}
```

Example: check the edges between grass and dirt.

`preview_2d_asset`

```json
{"type":"grass","source":"your_mods/meadow/pack/Content/Images/Tiles_2.png"}
```

Example: check a Gray Brick Wall around an opening.

`preview_2d_asset`

```json
{"type":"wall","source":"your_mods/hall/pack/Content/Images/Wall_5.png"}
```

The game can select different texture variants.
