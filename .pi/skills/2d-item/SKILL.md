---
name: 2d-item
description: Create or check Terraria item art for inventory slots, world drops, held items, animated icons and food platters.
---

# Item art

Follow [Terraria pixel art](../2d-art/SKILL.md) for design approval and paid requests.
For a specification question, give the texture key, dimensions and sampled frames. Stop there.

## Which views change?

Use `type=food` when the game uses separate images for the inventory, hand and platter.
A reused hamburger PNG contains all three states. Check the complete PNG with `type=food`.
Use `type=item_sheet` when the item itself changes frames over time.
Choose `animate` for one approved PNG, `assemble` for ordered frames or `check` for a finished animation.
Use `type=item` for a single image. Confirm where the animation appears. A moving companion has a separate sprite.
If you reuse a PNG, run `action=check` on the final file. Use the same item type for the final check.

Trace the requested views in the draw calls. Check inventory in `UI/ItemSlot.cs`, drops in `Main.DrawItem_GetBasics` and held art in `Player.GetItemDrawFrame` and `PlayerDrawLayers.cs`.
Record the texture and source rectangle for each view. If multiple views share pixels, edit the shared pixels once. Review every affected view.
If the player wants only one shared view changed, explain the other effects before replacing the texture.

For example, compare a bow's inventory icon with its held sprite. Check whether they use the same item texture.
The arrow in flight belongs to [projectiles](../2d-projectile/SKILL.md).
Use [equipment](../2d-equipment/SKILL.md) for sprites displayed on the player when equipped.
Use [tiles and furniture](../2d-tile/SKILL.md) for sprites displayed in the world after placement.
Use this skill for their inventory icons.

## Select the original

For a replacement, extract the exact target. For a new item, choose an original with a similar use, silhouette and material.
For example, call `find_game_asset` with `{"action":"extract","source":"vanilla","key":"Images/Item_75"}`.
Use the full-size PNG path from `items[0].png` for the original sheet.
The 75 in the key is a game item number. For extraction by `id`, copy the search result ID.
For a replacement that preserves the existing sheet layout, keep the complete sheet as the reference.

Replace the placeholders before calling `generate_2d_asset`. Use workspace-relative paths for project files.
Supply a fresh name for generation. For offline sheet assembly, omit `name` for automatic naming or choose a fresh one.

| Placeholder | Value |
| --- | --- |
| `your_mods/<mod_directory_name>` | The bound mod directory. |
| `<reference_png>` | The extracted static item PNG. Keep it to process the cached PNG offline. |
| `<item_name>` | A fresh preview name for the generated icon. |
| `<finished_png>` | The final static item PNG, including a reused game image. |
| `<first_png>` | The first approved frame without gap rows. |
| `<second_png>` | The next frame with the same dimensions. |
| `<finished_sheet_png>` | The complete animated item PNG to check. |
| `<food_sheet_png>` | The complete original PNG for the selected food. |
| `<finished_food_sheet_png>` | The finished PNG with all three food states. |

## Reuse a vanilla texture

Read the vanilla item texture path from C#. Omit the `Terraria/` prefix when passing the key to `find_game_asset`.
For example, for `Terraria/Images/Item_4015` (hamburger), call `find_game_asset` with `{"action":"extract","source":"vanilla","key":"Images/Item_4015"}`.
Pass the full PNG from `items[0].png` for both `reference` and `source` to `generate_2d_asset`.
Use `action=check` with the type for that game view.
For the hamburger, check all three rows with `type=food`. Review the resulting Art Card in `.preview/`.
Leave the vanilla binding in C#. The mod needs no copy of this PNG.

## Static item

Use [static images](../2d-static/SKILL.md) for recoloring, generation, offline processing and checks.
Keep `type=item` when using those color settings. Choose a fresh name for each recolor. This example shifts the hue to blue.

```json
{"action":"recolor","type":"item","modDir":"your_mods/<mod_directory_name>","reference":"<reference_png>","name":"<item_name>","mode":"hue","targetColor":"#3366ff"}
```

```json
{"action":"recolor","type":"item","modDir":"your_mods/<mod_directory_name>","reference":"<reference_png>","out":"your_mods/<mod_directory_name>/.preview/star_v1.png","mode":"hue","targetColor":"#3366FF"}
```

```json
{"action":"recolor","type":"item","modDir":"your_mods/<mod_directory_name>","reference":"<reference_png>","out":"your_mods/<mod_directory_name>/.preview/star_v2.png","mode":"hue","targetColor":"#9933FF"}
```

For a redraw, replace the example subject and palette with the approved design.

```json
{"action":"generate","type":"item","modDir":"your_mods/<mod_directory_name>","reference":"<reference_png>","name":"<item_name>","prompt":"Draw a green firefly bottle with a white glint. Use a few large shapes, broad shadows and sparse highlights.","palette":["#183644","#86e5ae","#ffffff"]}
```

If you have only a generic image card, run `action=check` on the finished PNG to get the item card.

```json
{"action":"check","type":"item","modDir":"your_mods/<mod_directory_name>","reference":"<reference_png>","source":"<finished_png>"}
```

Inspect the comparison preview. Compare the visible outline and empty margins at native size.
Extra padding can make the item look smaller in a slot. Recheck the drop and held position after cropping.

## Animated item

Choose the effect or frames from the player's request. Confirm the design and affected views before editing.
These calls run offline without another paid request. Omit `sheet` for all three.

For one approved static image, use `action=animate`. Choose the effect that fits the request.

| Effect | Motion | Frames | Seconds |
| --- | --- | --- | --- |
| `glow` | Gradual lighting | 8 | 2 |
| `twinkle` | Sparkles | 6 | 1.5 |
| `pulse` | Quick beat | 6 | 0.6 |
| `shine` | Moving highlight | 8 | 2 |

Override `frames` (2 to 64), `duration` (seconds per loop) or `strength` (greater than 0 and up to 1) as needed.
New animations include the world drop by default. Set `world=false` for inventory animation alone.

```json
{"action":"animate","type":"item_sheet","modDir":"your_mods/<mod_directory_name>","reference":"<finished_png>","animation":"glow"}
```

For distinct poses, use `action=assemble` with 2 to 64 equal-size PNGs in playback order.
The tool adds two gap rows after each frame.

```json
{"action":"assemble","type":"item_sheet","modDir":"your_mods/<mod_directory_name>","reference":"<first_png>","sources":["<first_png>","<second_png>"],"duration":1}
```

For a complete vertical sheet, use `action=check` with one frame or a matching sheet as the reference.
Reuse saved settings when available. Otherwise supply the verified frame count and loop duration, as below.
If timing or frame count is unknown, check the registration or ask the author. Never infer them from dimensions.

```json
{"action":"check","type":"item_sheet","modDir":"your_mods/<mod_directory_name>","reference":"<first_png>","source":"<finished_sheet_png>","frames":2,"duration":1}
```

For a new tModLoader item, use the returned `ticksPerFrame` and `frames` in `SetStaticDefaults`.
Register `Main.RegisterItemAnimation(Type, new DrawAnimationVertical(ticksPerFrame, frames))`.
For world animation also set `ItemID.Sets.AnimatesAsSoul[Type] = true`.
For a Resource Pack, preserve the existing layout and playback. Use [sprite sheets](../2d-sheet/SKILL.md) for advanced mapping such as replacing one cell of Item_75.
Review the loop boundary, frame alignment and actual timing. Send the animation preview, Art Card and finished PNG links to the player.

## Food states

The three equal rows represent different uses. Check each separately.
Inventory and drops skip the bottom two pixel rows of the first cell. Held art uses the full middle row.
`TileDrawing.cs` uses the full bottom row on a food platter. The food template shows full cells.
Check the actual crop before approving details near the lower edge.

```json
{"action":"check","type":"food","modDir":"your_mods/<mod_directory_name>","reference":"<food_sheet_png>","source":"<finished_food_sheet_png>"}
```

## Review the item card

Open `design-card.modpage.html`. Compare the original and finished PNG at native size and with nearest-neighbor zoom.
The returned card shows the comparison and, for sheets, frame strips.
Item cards include the inventory slot and world drop automatically. Use `itemPreview` only to specify the held view or grip.
Set `held` to `true` to preview both directions. Set `held` to `false` if the game hides the sprite. Omit `held` if the pose is unknown.
For a known hand position, set `itemPreview.grip` to `[x,y]` in pixels from the top left of the sampled frame.
Food cards preview both held directions by default.
These views are offline simulations. Do not pay to generate scenes.

- Slot. Check apparent size and transparent padding.
- Drop. Check contrast against the world background.
- Held. Check alignment with the hand and facing in both directions. Omit this scene if the game hides the held sprite.
- Plated food. Check that the bottom row appears on the platter.

Mark unconfirmed views as pending. Send the preview and item card link to the player. Include a link to the finished PNG.
Use [Mod Page](../mod-page/SKILL.md) feedback to identify the view and frame to revise. Keep the previous version and repeat the affected checks.

## Bind and verify

For integration, bind the approved PNG to the intended Resource Pack key or tModLoader item texture.
For animated items, verify inventory registration and world animation separately.
Run in-game checks for loading, each affected view, an unchanged item and restoration after disabling the change.
Report client observations separately from simulations and compilation results. If a view differs, check the binding and sampled rectangle.
