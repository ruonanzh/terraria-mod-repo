---
name: 2d-hair
description: Design and check normal and under-hat hairstyles.
---

# Design and check normal and under-hat hairstyles

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, review and integration.
For cell mapping and previews, see [sprite sheets](../2d-sheet/SKILL.md).

Replace every value in angle brackets before calling `generate_2d_asset`.
Use workspace-relative paths for files in the bound mod directory. For extracted originals, use the PNG path returned by `find_game_asset`.

| Placeholder | Value |
| --- | --- |
| `your_mods/<mod_directory_name>` | The bound mod directory. |
| `<original_hat_hair_png>` | The extracted 40 by 784 under-hat hair sheet for the selected style. |
| `<candidate_hat_hair_png>` | The complete 40 by 784 replacement sheet for the same style. |
| `<body_layer_png>` | The body PNG for the 40 by 56 layer behind the hair. |
| `<hair_tint>` | The preview color for hair frame 0 in `#RRGGBB` format. |
| `<hat_layer_png>` | The selected hat PNG for the 40 by 56 layer over the hair. |

Use the exact approved concept PNG. Confirm silhouette, light and dark colors and the identifying strands.
For a redraw, describe the cut and facing. Group light and shadow into a few broad, connected shapes. Use small highlights sparingly.
Derive separate normal and under-hat silhouettes from that design. Confirm the back hair and collar order in PlayerDrawLayers.
Each sheet has 14 cells. Body frames 0 through 6 use cell 0. Body frames 7 through 19 use cells 1 through 13.
At stride 56, the hair template samples 54 rows by default. If the draw call samples 56 rows, set `"sample":[40,56]` for a 40-pixel sheet or `"sample":[42,56]` for a 42-pixel sheet.

```json
{"action":"check","type":"hair","modDir":"your_mods/<mod_directory_name>","reference":"<original_hat_hair_png>","source":"<candidate_hat_hair_png>","sheet":{"template":"hair","layers":[{"source":"<body_layer_png>","crop":[0,0,40,56]},{"frame":0,"tint":"<hair_tint>"},{"source":"<hat_layer_png>","crop":[0,0,40,56]}]}}
```

Repeat the check with actual hat textures and uncovered hair. Compare light and dark dyes. Compare hats that reveal hair with hats that hide hair. Then remove the hat.
If a strand clips, repair the affected silhouette and check every body frame that uses the cell.
