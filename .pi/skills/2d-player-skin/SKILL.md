---
name: 2d-player-skin
description: Change a shared base player part and preview its layers.
---

# Change a shared base player part and preview its layers

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, review and integration.
For cell mapping and previews, see [sprite sheets](../2d-sheet/SKILL.md).

Confirm that the player wants a base appearance change. Route removable clothing to [equipment](../2d-equipment/SKILL.md).
Trace PlayerTextureID and PlayerDataInitializer. For each variant, list the inherited files and parts. Identify which other variants or characters use the same files.
For outerwear, inspect parts 6 and 13 and verify inheritance from variant 0 or 4.
Choose the smallest region that contains the approved detail. Preserve the surrounding silhouette and transparent pixels.

Player_0_0 measures 40 by 1118. Keep its shortened last cell. For Player_0_13 at 360 by 224, check the composite coat layout.

Compare the base, equipped appearance and removal. Check dye, occlusion and an unselected variant in both directions.
If an unintended character changes, restore the shared file. Propose a separate wearable or a targeted drawing change before continuing.
