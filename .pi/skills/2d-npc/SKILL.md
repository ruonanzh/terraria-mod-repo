---
name: 2d-npc
description: Draw and repair enemy or critter poses across animation states.
---

# Draw and repair enemy or critter poses across animation states

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, review and integration.
For a single pose, see [static images](../2d-static/SKILL.md).
For cell mapping and previews, see [sprite sheets](../2d-sheet/SKILL.md).

Replace every value in angle brackets before calling `generate_2d_asset`.
Use workspace-relative paths for files in the bound mod directory. For extracted originals, use the PNG path returned by `find_game_asset`.

| Placeholder | Value |
| --- | --- |
| `your_mods/<mod_directory_name>` | The bound mod directory. |
| `<rest_frame_png>` | The complete 32 by 26 resting frame cropped from NPC_1. |
| `<pose_name>` | A fresh preview name for the resting pose. |
| `<approved_concept_png>` | The exact concept PNG approved by the player. Reuse it for related poses. |
| `<palette_gpl>` | The approved GPL palette in the bound mod. If the call that generated a static image saved the palette, use its `palettePath`. |
| `<slime_sheet_png>` | The complete original NPC_1 sheet used for the frame crop. |
| `<sheet_name>` | A fresh preview name for the assembled sheet. |
| `<pose_png>` | The finished resting pose at the generation call's `path`. Use it for cell 0 after approval. |

Check Main.cs and NPC.cs for the target build. List the actions sharing each pose.
For NPC_1, start with the resting shape and its most compressed pose. Review the silhouette and ground contact before drawing transitions.
Use the complete same-action frame as reference. Use the exact approved concept PNG as playerRef.
Adapt the sprout slime prompt to the requested design.

```json
{"action":"generate","type":"npc","modDir":"your_mods/<mod_directory_name>","reference":"<rest_frame_png>","pose":true,"name":"<pose_name>","playerRef":"<approved_concept_png>","palette":"<palette_gpl>","prompt":"Draw a resting sprout slime facing left. Keep the leaf upright and the base planted."}
```

Review the finished pose before assembly. For a page, use one scale and pitch, then crop each corrected cell.

```json
{"action":"assemble","type":"npc","modDir":"your_mods/<mod_directory_name>","reference":"<slime_sheet_png>","name":"<sheet_name>","sheet":{"build":"1.4.6.2/27049944","template":"slime","mapping":[{"source":"<pose_png>","to":0}]}}
```

The sheet is 32 by 52. Check both 26-row cells in idle, moving and special states.
Watch the original grayscale texture under game tint. Compare facing, landing and acceleration.
Repair only the faulty cell and review every action that shares it. Preserve the first output for comparison.
For segmented creatures or phase changes, trace separate parts, heads and custom drawing before applying a template.
