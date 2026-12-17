---
name: 2d-equipment
description: Design removable headgear, composite shirts and legwear.
---

# Design removable headgear, composite shirts and legwear

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, review and integration.
For cell mapping and previews, see [sprite sheets](../2d-sheet/SKILL.md).

Use [items](../2d-item/SKILL.md) for the icon. Confirm the approved silhouette, materials and palette before changing individual parts.
Trace PlayerDrawSet, PlayerDrawLayers and EquipLoader. Start with a masked recolor. For a new shape, group light and shadow into broad connected areas.
For a 360 by 224 copper coat, columns 0 and 1 hold torso and shoulder parts across four rows.
Columns 2 through 6 hold arm poses. Columns 7 and 8 hold four stretch levels.
Check for a glow layer before treating a 448-row texture as one coat.

Review the torso, shoulders and arms alone and together. Preserve empty cells.
Check seams on both body types while the character walks, jumps, sits and raises the arms. Compare both facing directions. Check dyes, vanity overrides and removal.
If a sleeve crosses the wrong shoulder, check the layer and cell mapping before redrawing.
