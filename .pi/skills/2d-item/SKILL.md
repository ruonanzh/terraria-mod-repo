---
name: 2d-item
description: Create or check Terraria item art for inventory slots, world drops, held items, animated icons and food platters.
---

# Item art

Follow [Terraria pixel art](../2d-art/SKILL.md) for design approval and paid requests.
For a specification question, give the texture key, dimensions and sampled frames. Stop there.

## Which views change?

Identify static inventory icons, animated items and three-state food separately. A moving companion has a separate sprite.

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

## Static item

Use [static images](../2d-static/SKILL.md) for new artwork. Use `process_2d_asset` for recoloring.
For a single icon from a sheet, crop the verified frame before changing its hue.
Replace the example paths with files in the bound project.

```json
{"action":"recolor","preview":"item","source":"your_mods/star/.preview/original.png","crop":[0,0,22,26],"mode":"hue","targetColor":"#3366FF","out":"your_mods/star/.preview/star_v1.png"}
```

```json
{"action":"recolor","preview":"item","source":"your_mods/star/.preview/original.png","crop":[0,0,22,26],"mode":"hue","targetColor":"#9933FF","out":"your_mods/star/.preview/star_v2.png"}
```

For new artwork, call `generate_2d_asset` after paid confirmation.

```json
{"action":"generate","type":"image","preview":"item","reference":"your_mods/star/.preview/original.png","prompt":"Draw a purple star pendant with a short gold chain.","size":[32,32],"block":2,"out":"your_mods/star/.preview/star_v1.png"}
```

To finish the saved image offline, use the returned raw PNG and matching reference.

```json
{"action":"finish","type":"image","preview":"item","source":"<raw_png>","reference":"<reference_png>","out":"your_mods/star/.preview/star_v2.png"}
```

## Animated item

Use `process_2d_asset` to animate one approved PNG offline.

```json
{"action":"animate","preview":"item","source":"your_mods/star/.preview/star_v2.png","animation":"twinkle","frames":8,"duration":1,"out":"your_mods/star/.preview/star_loop.png"}
```

| Effect | Motion | Frames | Seconds |
| --- | --- | --- | --- |
| `glow` | Gradual lighting | 8 | 2 |
| `twinkle` | Sparkles | 6 | 1.5 |
| `pulse` | Quick beat | 6 | 0.6 |
| `shine` | Moving highlight | 8 | 2 |

Use the returned frame count and ticks per frame in `Main.RegisterItemAnimation(Type, new DrawAnimationVertical(ticksPerFrame, frames))`.
For a moving world drop, set `ItemID.Sets.AnimatesAsSoul[Type] = true`.
For distinct poses, use [sprite sheets](../2d-sheet/SKILL.md). Add two transparent rows after each frame in a new vertical item animation.
For a Resource Pack, preserve the existing layout and playback.

## Food states

The three equal rows represent the inventory icon, held food and plated food.
Inventory and drops skip the bottom two pixel rows of the first cell. Held art uses the full middle row.
`TileDrawing.cs` uses the full bottom row on a food platter. Verify all three views.

## Deliver the design card

Before delivery, check the finished icon against the player's requested item and design.
Direct reuse of an unchanged vanilla texture requires no Art Card.

Set `"preview":"item"` when generating, finishing, recoloring or animating an item icon.
The art tool returns the finished PNG and its HTML Art Card.
For an existing custom icon without a card, call `process_2d_asset` on the finished PNG.

```json
{"action":"preview","source":"your_mods/star/.preview/star_v1.png","preview":"item"}
```

Open the returned Art Card. Check native size, silhouette, colors, transparent margins and each available view.
These views are offline simulations. Mark missing views as pending.

- Slot. Check apparent size and transparent padding.
- Drop. Check contrast against the world background.
- Held. Check alignment with the hand and facing in both directions. Omit this scene if the game hides the held sprite.
- Plated food. Check that the bottom row appears on the platter.
- Animation. Check frame alignment, playback speed and loop continuity.

Include both returned Markdown links in your next assistant message before making further tool calls.
Use the actual returned paths and translate the labels into the player's language.

```md
[Art Card](your_mods/star/.preview/star_v1.modpage.html)

[Finished PNG](your_mods/star/.preview/star_v1.png)
```

Deliver each icon and card before starting the next item.
Show the current version and explain any suggested changes. Wait for approval before revising the artwork.
Use [Mod Page](../mod-page/SKILL.md) feedback to identify the view and frame to revise.
Keep the previous version. Use a new output path and repeat the checks and delivery for each revision.

For integration, bind the approved PNG to the intended Resource Pack key or tModLoader item texture.
For animated items, verify inventory registration and world animation separately.
Run in-game checks for loading, each affected view, an unchanged item and restoration after disabling the change.
Report client observations separately from simulations and compilation results. If a view differs, check the binding and sampled rectangle.
