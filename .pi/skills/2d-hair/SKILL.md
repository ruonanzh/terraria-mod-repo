---
name: 2d-hair
description: Design and check normal and under-hat hairstyles.
---

# Design and check normal and under-hat hairstyles

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, references, local processing, checks and recovery.
Use the bound project and replace example paths with the selected files.

Use the exact approved concept PNG. Confirm silhouette, light and dark colors and the identifying strands.
For a redraw, describe the cut and facing. Group light and shadow into a few broad, connected shapes. Use small highlights sparingly.
Derive separate normal and under-hat silhouettes from that design. Confirm the back hair and collar order in PlayerDrawLayers.
Each sheet has 14 cells. Body frames 0 through 6 use cell 0. Body frames 7 through 19 use cells 1 through 13.
At stride 56, the measured vanilla build samples 54 rows. The tModLoader 1.4.4.9+2026.10.3.1 branch samples 56.

```json
{"action":"check","type":"hair","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/hat_hair.png","source":"your_mods/Spring/.preview/new_hat_hair.png","sheet":{"build":"1.4.6.2/27049944","template":"hair","layers":[{"source":"your_mods/Spring/.preview/body.png","crop":[0,0,40,56]},{"frame":0,"tint":"#dcb877"},{"source":"your_mods/Spring/.preview/hat.png","crop":[0,0,40,56]}]}}
```

Repeat with actual hat textures and uncovered hair. Compare light and dark dyes, revealing and hiding hats, then remove the hat.
If a strand clips, repair the affected silhouette and check every body frame that uses the cell.
