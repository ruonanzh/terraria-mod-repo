---
name: 2d-projectile
description: Create poses for pets that follow the player or check frames for rotating projectiles.
---

# Create following pet poses or check rotating projectile frames

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, review and integration.
For cell mapping and previews, see [sprite sheets](../2d-sheet/SKILL.md).

Replace every value in angle brackets before calling `generate_2d_asset`.
Use workspace-relative paths for files in the bound mod directory. For extracted originals, use the PNG path returned by `find_game_asset`.

| Placeholder | Value |
| --- | --- |
| `your_mods/<mod_directory_name>` | The bound mod directory. |
| `<original_bunny_png>` | The extracted 48 by 320 `Projectile_111` sheet. |
| `<bunny_preview_name>` | A fresh preview name for the assembled bunny sheet. |
| `<bunny_pose_page_png>` | The four-column PNG of approved poses with the rising pose in the first 48 by 40 cell of row two. |

Trace Projectile.cs and Main.cs to confirm the drawing owner. For a town pet, use [town NPCs](../2d-town-npc/SKILL.md).
For Projectile_111, obtain the player's approval for poses 0, 4, 6 and 7 before drawing transitions.
For generation, use pose with the corresponding original and approved design. Describe a single action such as a rabbit rising with tucked feet.
Keep the same facing direction and pixel scale across the page.

```json
{"action":"assemble","type":"projectile","modDir":"your_mods/<mod_directory_name>","reference":"<original_bunny_png>","name":"<bunny_preview_name>","sheet":{"template":"bunny","mapping":[{"to":4,"source":"<bunny_pose_page_png>","crop":[0,40,48,40]}]}}
```

This crop selects the fifth cell on a four-column page. Compare the 48 by 320 sheet with the original.
Idle uses 0, running uses 0 through 6, rising uses 4, falling uses 6 and following uses 7.
Review shared poses after every repair. Correct reversed cells individually after checking game flips.
For rotation, trace the draw origin and offsets. Check the center across angles and both directions.
Test summon, turn, jump, catch-up and dismissal. Check the item and Buff images separately.
