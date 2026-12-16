---
name: 2d-item
description: Create or check item icons, animated drops and food states.
---

# Create or check item icons, animated drops and food states

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, references, local processing, checks and recovery.
Use the bound project and replace example paths with the selected files.

Choose a same-use original by silhouette, light and material. Preserve its scale, empty border and palette roles.
For a static item such as Item_188 (20 by 26), compare the inventory slot and world drop.
Extra transparent padding can shrink the apparent icon. Check both views again after cropping.
For a local edit, keep only the selected region visible in the mask. Keep highlights sparse.
For a requested redraw, name the object and identifying detail in one or two English sentences.

```json
{"action":"generate","type":"static","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/bottle.png","name":"bottle","canvas":[960,1248],"prompt":"Draw a green firefly bottle with a white glint. Use a few large shapes, broad shadows and sparse highlights.","palette":["#183644","#86e5ae","#ffffff"]}
```

Use the raw image and geometry in the local processing example. Approve the still before deriving light changes locally.

## Distinguish animation from state changes

Check Main.cs, UI/ItemSlot.cs and DrawAnimationVertical. Item_75 stores eight forward cells at a stride of 26.
Only the first 24 rows of each cell are sampled. Keep the two gap rows unchanged.

```json
{"action":"assemble","type":"item_sheet","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/Item_75.png","name":"star_glint","sheet":{"build":"1.4.6.2/27049944","template":"star","mapping":[{"to":3,"source":"your_mods/Spring/.preview/glint22x24.png"}]}}
```

Compare the inventory's 14 steps with the world's 15 steps and the five-count threshold. Check reversal and the last frame.
If a highlight disappears, inspect the gap rows. Check world animation registration separately for a new item.
For food, compare three uses independently. A same-size swap can put the wrong image on the plate.

```json
{"action":"check","type":"item_sheet","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/meal.png","source":"your_mods/Spring/.preview/new_meal.png","sheet":{"build":"1.4.6.2/27049944","template":"food"}}
```

Check inventory, held and plated views. Keep the internal name stable for a new collectible.
Check both localized names, crafting, stacking and a fresh reload after changing the display name.
