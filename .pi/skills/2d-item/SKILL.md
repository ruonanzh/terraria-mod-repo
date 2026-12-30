---
name: 2d-item
description: Create or check Terraria item art for inventory slots, world drops, held items, animated icons and food platters.
---

# Item art

Follow [Terraria pixel art](../2d-art/SKILL.md) for design approval and paid requests.
For a specification question, give the texture key, dimensions and sampled frames. Stop there.

## Shared textures

Inventory icons, world drops and held items may share the same texture.
Replacing that texture can change how the item looks in all three places.

## Find a reference

For a replacement, extract the original item texture. Keep its dimensions and frame layout.

Example: replace the Fallen Star.

`find_game_asset`

```json
{"action":"search","type":"Item","query":"Fallen Star"}
```

`find_game_asset`

```json
{"action":"extract","key":"Images/Item_75"}
```

For a new item, look for vanilla items with a similar shape or use.

Example: find a reference for a roast duck wrap.

`find_game_asset`

```json
{"action":"search","type":"Item","query":"roast duck wrap"}
```

`find_game_asset`

```json
{"action":"extract","key":"Images/Item_4032"}
```

If the item uses several frames, follow [sprite sheets](../2d-sheet/SKILL.md).

## Item with a static icon

Use a single PNG for an item whose icon stays the same, such as a sword or pendant.
For a replacement, recolor the complete original icon.
Use a single frame from a sprite sheet only when making a separate static icon.

Example: recolor the Wooden Chair inventory icon.

`process_2d_asset`

```json
{"action":"recolor","source":"<wooden_chair_png>","mode":"gradient","gradient":["#211310","#603825","#B57C50"],"out":"your_mods/walnut/.preview/chair_v1.png"}
```

Example: compare a darker version.

`process_2d_asset`

```json
{"action":"recolor","source":"<wooden_chair_png>","mode":"gradient","gradient":["#160D09","#46291C","#936040"],"out":"your_mods/walnut/.preview/chair_v2.png"}
```

## Item with an animated icon

An animated icon cycles through frames stacked vertically in one PNG.

For a color change, recolor the complete original sheet.
This preserves the original poses, frame order and gaps.

For a new effect, use the original item layout.
Terraria controls the playback speed of a replacement.

Example: recolor all eight Fallen Star frames.

`process_2d_asset`

```json
{"action":"recolor","source":"<fallen_star_png>","mode":"hue","targetColor":"#9933FF","out":"your_mods/star/.preview/star_v1.png"}
```

Example: animate a separate 22 × 24 icon with the Fallen Star layout.

`process_2d_asset`

```json
{"action":"animate","key":"Images/Item_75","source":"your_mods/star/.preview/star_icon.png","animation":"twinkle","out":"your_mods/star/.preview/star_v2.png"}
```

Default frame counts and durations for new animations

| Effect | Motion | Frames | Seconds |
| --- | --- | --- | --- |
| `glow` | Gradual lighting | 8 | 2 |
| `twinkle` | Sparkles | 6 | 1.5 |
| `pulse` | Quick beat | 6 | 0.6 |
| `shine` | Moving highlight | 8 | 2 |

## Item as food in the game

A three-state food texture contains three equal rows in one PNG.
The game selects a row based on where the food appears.
The rows do not play in sequence.

| Row | Where the food appears | Pixels used |
| --- | --- | --- |
| Top | Inventory and world drops | All except the bottom two pixel rows |
| Middle | In the player's hand | Full row |
| Bottom | On a food platter | Full row |

Example: recolor all three Roasted Duck states.

`process_2d_asset`

```json
{"action":"recolor","source":"<roasted_duck_png>","mode":"hue","targetColor":"#C86024","out":"your_mods/duck/.preview/duck_v1.png"}
```

## Item art generation

Use AI-generated artwork only when the player explicitly requests AI image generation.

Follow [static images](../2d-static/SKILL.md) for AI-generated artwork.
Call `generate_2d_asset` after paid confirmation.

Example: generate a new item icon.

`generate_2d_asset`

```json
{"action":"generate","type":"image","reference":"<vanilla_icon_png>","prompt":"Draw a purple star pendant with a short gold chain.","size":[32,32],"block":2,"out":"your_mods/star/.preview/pendant_v1.png"}
```

## Integrate item art

Use the exact vanilla key under `pack/Content/Images/` for a replacement.
Keep the original frame count and ticks per frame. Check inventory, held and dropped views.
For a code mod, put custom PNGs under `modder/assets/`. Check the texture path in the code.
An animated preview alone does not change playback in the game.

## Deliver the design card

Before delivery, check the finished icon against the player's requested item and design.
Direct reuse of an unchanged vanilla texture requires no Art Card.

Use `preview_2d_asset` on the selected PNG to create an Art Card.

Example: compare a static inventory icon.

`preview_2d_asset`

```json
{"type":"item","source":"your_mods/walnut/.preview/chair_v2.png","key":"Images/Item_34"}
```

Example: compare an animated item.

`preview_2d_asset`

```json
{"type":"animated_item","source":"your_mods/star/.preview/star_v1.png","key":"Images/Item_75"}
```

Example: compare food in the inventory, in the player's hand and on a platter.

`preview_2d_asset`

```json
{"type":"food","source":"your_mods/duck/.preview/duck_v1.png","key":"Images/Item_4032"}
```

Example: preview a new item icon.

`preview_2d_asset`

```json
{"type":"item","source":"your_mods/star/.preview/pendant_v1.png"}
```

Check the finished icon and Art Card against the player's requested design.

Share the returned Art Card and finished PNG links with the player.
Use the actual returned paths and translate the labels into the player's language.

```md
[Art Card](your_mods/star/.preview/star_v1.modpage.html)

[Finished PNG](your_mods/star/.preview/star_v1.png)
```

Show the current version and explain any suggested changes. Wait for approval before revising the artwork.
Use [Mod Page](../mod-page/SKILL.md) feedback to identify the view and frame to revise.
Keep the previous version. Use a new output path and repeat the checks and delivery for each revision.

For an approved client test, check loading, each affected view, an unchanged item and restoration after disabling the change.
Report client observations separately from simulations and compilation results. If a view differs, check the binding and sampled rectangle.
