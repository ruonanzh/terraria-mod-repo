---
name: 2d-player-skin
description: Change a shared base player part and preview its layers.
---

# Change a shared base player part and preview its layers

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, references, local processing, checks and recovery.
Use the bound project and replace example paths with the selected files.

Confirm that the player wants a base appearance change. Route removable clothing to [equipment](../2d-equipment/SKILL.md).
Trace PlayerTextureID and PlayerDataInitializer. List each variant, inherited file, part and other users.
For outerwear, inspect parts 6 and 13 and verify inheritance from variant 0 or 4.
Choose the smallest region that contains the approved detail. Preserve the surrounding silhouette and transparent pixels.

```json
{"action":"assemble","type":"player_skin","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/Player_0_0.png","name":"face_detail","sheet":{"build":"1.4.6.2/27049944","template":"skin","mapping":[{"to":0,"source":"your_mods/Spring/.preview/detail.png","offset":[12,10]}],"layers":[{"frame":0},{"source":"your_mods/Spring/.preview/hair.png","crop":[0,0,40,54]}]}}
```

Player_0_0 measures 40 by 1118. Keep its shortened last cell. For Player_0_13 at 360 by 224 use skin_coat.

```json
{"action":"refs","type":"player_skin","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/Player_0_13.png","sheet":{"build":"1.4.6.2/27049944","template":"skin_coat"}}
```

Compare the base, equipped appearance and removal. Check dye, occlusion and an unselected variant in both directions.
If an unintended character changes, restore the shared file. Propose a separate wearable or a targeted drawing change before continuing.
