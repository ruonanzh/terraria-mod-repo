---
name: 2d-tile
description: Replace furniture, terrain blocks, grass and background walls. Preview the result in a sample scene.
---

# Terraria tiles and furniture

Follow [2D art](../2d-art/SKILL.md) for approval and packaging.
Use [items.tsv](../../../docs/game-data/items.tsv) and [tile objects](../../../docs/game-data/tile-objects.json) to locate the requested style and directions.
For the inventory icon, see [item art](../2d-item/SKILL.md).

For example, `Images/Tiles_59` has 16 columns and 15 rows.
Each tile uses 16 × 16 pixels at an 18-pixel stride.
For a Wooden Chair, `Images/Item_34` is the icon. Both directions occupy the top-left 36 × 40 region of `Images/Tiles_15`.
The two tile rows use 16 and 18 pixels.

Example: recolor both directions with a full-size mask that selects only the chair pixels.

`process_2d_asset`

```json
{"action":"recolor","source":"<tiles_15_png>","mask":"your_mods/walnut/.preview/chair_mask.png","mode":"gradient","gradient":["#211310","#603825","#B57C50"],"out":"your_mods/walnut/.preview/chairs_v1.png"}
```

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
Check the drawing code if the [sheet layout](../2d-sheet/SKILL.md#check-the-original-layout) is unclear.
