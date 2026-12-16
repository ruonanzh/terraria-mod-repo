---
name: 2d-item
description: Create or check item icons, animated drops and food states.
---

# Create or check item icons, animated drops and food states

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, review and integration.
For a single icon, see [static images](../2d-static/SKILL.md).
For cell mapping and previews, see [sprite sheets](../2d-sheet/SKILL.md).

Replace every value in angle brackets before calling `generate_2d_asset`.
Use workspace-relative paths for files in the bound mod directory. For extracted originals, use the PNG path returned by `find_game_asset`.

| Placeholder | Value |
| --- | --- |
| `your_mods/<mod_directory_name>` | The bound mod directory. |
| `<reference_png>` | The extracted same-use original item icon. Keep this reference to process the cached PNG offline. |
| `<item_name>` | A fresh preview name for the generated icon. |
| `<star_sheet_png>` | The complete original Item_75 sheet extracted for this build. |
| `<star_sheet_name>` | A fresh preview name for the assembled sheet. |
| `<glint_frame_png>` | One approved 22 by 24 replacement frame for cell 3, without gap rows. |
| `<food_sheet_png>` | The complete original sheet extracted for the selected food. |
| `<finished_food_sheet_png>` | The complete replacement sheet prepared for the same food, including all three states. |

Choose a same-use original by silhouette, light and material. Preserve its scale, empty border and palette roles.
For a static item such as Item_188 (20 by 26), compare the inventory slot and world drop.
Extra transparent padding can shrink the apparent icon. Check both views again after cropping.
For a local edit, keep only the selected region visible in the mask. Keep highlights sparse.
For a requested redraw, name the object and identifying detail in one or two English sentences.
Replace the example bottle prompt and colors with the requested design and approved palette.

```json
{"action":"generate","type":"static","modDir":"your_mods/<mod_directory_name>","reference":"<reference_png>","name":"<item_name>","prompt":"Draw a green firefly bottle with a white glint. Use a few large shapes, broad shadows and sparse highlights.","palette":["#183644","#86e5ae","#ffffff"]}
```

Review the returned comparison preview. Approve the static image before deriving light changes locally.

## Distinguish animation from state changes

Check Main.cs, UI/ItemSlot.cs and DrawAnimationVertical. Item_75 stores eight forward cells at a stride of 26.
Only the first 24 rows of each cell are sampled. Keep the two gap rows unchanged.

```json
{"action":"assemble","type":"item_sheet","modDir":"your_mods/<mod_directory_name>","reference":"<star_sheet_png>","name":"<star_sheet_name>","sheet":{"build":"1.4.6.2/27049944","template":"star","mapping":[{"to":3,"source":"<glint_frame_png>"}]}}
```

Compare the inventory's 14 steps with the world's 15 steps and the five-count threshold. Check reversal and the last frame.
If a highlight disappears, inspect the gap rows. Check world animation registration separately for a new item.
For food, compare three uses independently. A same-size swap can put the wrong image on the plate.

```json
{"action":"check","type":"item_sheet","modDir":"your_mods/<mod_directory_name>","reference":"<food_sheet_png>","source":"<finished_food_sheet_png>","sheet":{"build":"1.4.6.2/27049944","template":"food"}}
```

Check inventory, held and plated views. Keep the internal name stable for a new collectible.
Check both localized names, crafting, stacking and a fresh reload after changing the display name.
