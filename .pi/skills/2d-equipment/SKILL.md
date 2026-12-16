---
name: 2d-equipment
description: Design removable headgear, composite shirts and legwear.
---

# Design removable headgear, composite shirts and legwear

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, references, local processing, checks and recovery.
Use the bound project and replace example paths with the selected files.

Use [items](../2d-item/SKILL.md) for the icon. Confirm the approved silhouette, materials and palette before changing individual parts.
Trace PlayerDrawSet, PlayerDrawLayers and EquipLoader. Start with a masked recolor. For a new shape, group light and shadow into broad connected areas.
Use head for the head anchor and legs for legFrame. Check the actual final cell height.
For a 360 by 224 copper coat, columns 0 and 1 hold torso and shoulder parts across four rows.
Columns 2 through 6 hold arm poses. Columns 7 and 8 hold four stretch levels.
Check for a glow layer before treating a 448-row texture as one coat.

```json
{"action":"assemble","type":"equipment","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/coat.png","name":"sleeve","sheet":{"build":"1.4.6.2/27049944","template":"coat","mapping":[{"to":2,"source":"your_mods/Spring/.preview/sleeve.png","crop":[0,0,8,8],"offset":[12,24]}],"layers":[{"source":"your_mods/Spring/.preview/body.png","crop":[0,0,40,56]},{"frame":0},{"frame":2,"tint":"#ccddee"}]}}
```

This example patches an eight-pixel square. Verify the actual sleeve bounds and draw order first.
Review the torso, shoulders and arms alone and together. Preserve empty cells.
Check seams on both body types, walking, jumping, sitting and raising arms. Compare both directions, dyes, vanity overrides and removal.
If a sleeve crosses the wrong shoulder, check the layer and cell mapping before redrawing.
