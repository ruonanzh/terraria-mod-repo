---
name: 2d-hair
description: Design and check normal and under-hat hairstyles.
---

# Design and check normal and under-hat hairstyles

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, review and integration.
For cell mapping and previews, see [sprite sheets](../2d-sheet/SKILL.md).

Use the exact approved concept PNG. Confirm silhouette, light and dark colors and the identifying strands.
For a redraw, describe the cut and facing. Group light and shadow into a few broad, connected shapes. Use small highlights sparingly.
Derive separate normal and under-hat silhouettes from that design. Confirm the back hair and collar order in PlayerDrawLayers.
Each sheet has 14 cells. Body frames 0 through 6 use cell 0. Body frames 7 through 19 use cells 1 through 13.

For a stride of 56, verify whether the draw call samples 54 or 56 rows. Check the actual width of 40 or 42 pixels.

Repeat the check with actual hat textures and uncovered hair. Compare light and dark dyes. Compare hats that reveal hair with hats that hide hair. Then remove the hat.
If a strand clips, repair the affected silhouette and check every body frame that uses the cell.
