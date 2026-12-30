---
name: 2d-tile
description: Replace Terraria tile and furniture sprites while preserving neighboring styles.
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

Use an image preview to compare the full sheet. Keep neighboring styles and gaps unchanged.
Check the drawing code if the [sheet layout](../2d-sheet/SKILL.md#check-the-original-layout) is unclear.
