---
name: 2d-player-skin
description: Change a shared base player part and preview its layers.
---

# Change a shared base player part and preview its layers

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, review and integration.
For cell mapping and previews, see [sprite sheets](../2d-sheet/SKILL.md).

Replace every value in angle brackets before calling `generate_2d_asset`.
Use workspace-relative paths for files in the bound mod directory. For extracted originals, use the PNG path returned by `find_game_asset`.

| Placeholder | Value |
| --- | --- |
| `your_mods/<mod_directory_name>` | The bound mod directory. |
| `<original_base_png>` | The extracted 40 by 1118 `Player_0_0` sheet. |
| `<face_preview_name>` | A fresh preview name for the face detail. |
| `<face_patch_png>` | The approved detail PNG to place at offset `[12,10]` in cell 0. |
| `<hair_layer_png>` | The hair PNG for the 40 by 54 layer over the face. |
| `<original_outerwear_png>` | The extracted 360 by 224 `Player_0_13` sheet for the outerwear reference check. |

Confirm that the player wants a base appearance change. Route removable clothing to [equipment](../2d-equipment/SKILL.md).
Trace PlayerTextureID and PlayerDataInitializer. For each variant, list the inherited files and parts. Identify which other variants or characters use the same files.
For outerwear, inspect parts 6 and 13 and verify inheritance from variant 0 or 4.
Choose the smallest region that contains the approved detail. Preserve the surrounding silhouette and transparent pixels.

```json
{"action":"assemble","type":"player_skin","modDir":"your_mods/<mod_directory_name>","reference":"<original_base_png>","name":"<face_preview_name>","sheet":{"template":"skin","mapping":[{"to":0,"source":"<face_patch_png>","offset":[12,10]}],"layers":[{"frame":0},{"source":"<hair_layer_png>","crop":[0,0,40,54]}]}}
```

Player_0_0 measures 40 by 1118. Keep its shortened last cell. For Player_0_13 at 360 by 224 use skin_coat.

```json
{"action":"refs","type":"player_skin","modDir":"your_mods/<mod_directory_name>","reference":"<original_outerwear_png>","sheet":{"template":"skin_coat"}}
```

Compare the base, equipped appearance and removal. Check dye, occlusion and an unselected variant in both directions.
If an unintended character changes, restore the shared file. Propose a separate wearable or a targeted drawing change before continuing.
