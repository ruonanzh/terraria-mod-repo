---
name: 2d-equipment
description: Design removable headgear, composite shirts and legwear.
---

# Design removable headgear, composite shirts and legwear

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, review and integration.
For cell mapping and previews, see [sprite sheets](../2d-sheet/SKILL.md).

Replace every value in angle brackets before calling `generate_2d_asset`.
Use workspace-relative paths for files in the bound mod directory. For extracted originals, use the PNG path returned by `find_game_asset`.

| Placeholder | Value |
| --- | --- |
| `your_mods/<mod_directory_name>` | The bound mod directory. |
| `<original_coat_png>` | The extracted 360 by 224 copper coat sheet. |
| `<sleeve_preview_name>` | A fresh preview name for the patched coat. |
| `<sleeve_patch_png>` | The approved sleeve PNG. The top-left 8 by 8 patch goes into cell 2. |
| `<body_layer_png>` | The body PNG for the 40 by 56 layer behind the coat. |
| `<sleeve_tint>` | The preview color for frame 2 in `#RRGGBB` format. |

Use [items](../2d-item/SKILL.md) for the icon. Confirm the approved silhouette, materials and palette before changing individual parts.
Trace PlayerDrawSet, PlayerDrawLayers and EquipLoader. Start with a masked recolor. For a new shape, group light and shadow into broad connected areas.
Use head for the head anchor and legs for legFrame. Check the actual final cell height.
For a 360 by 224 copper coat, columns 0 and 1 hold torso and shoulder parts across four rows.
Columns 2 through 6 hold arm poses. Columns 7 and 8 hold four stretch levels.
Check for a glow layer before treating a 448-row texture as one coat.

```json
{"action":"assemble","type":"equipment","modDir":"your_mods/<mod_directory_name>","reference":"<original_coat_png>","name":"<sleeve_preview_name>","sheet":{"template":"coat","mapping":[{"to":2,"source":"<sleeve_patch_png>","crop":[0,0,8,8],"offset":[12,24]}],"layers":[{"source":"<body_layer_png>","crop":[0,0,40,56]},{"frame":0},{"frame":2,"tint":"<sleeve_tint>"}]}}
```

This example patches an eight-pixel square. Verify the actual sleeve bounds and draw order first.
Review the torso, shoulders and arms alone and together. Preserve empty cells.
Check seams on both body types while the character walks, jumps, sits and raises the arms. Compare both facing directions. Check dyes, vanity overrides and removal.
If a sleeve crosses the wrong shoulder, check the layer and cell mapping before redrawing.
