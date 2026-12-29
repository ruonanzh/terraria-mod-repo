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
If the reference contains several frames, select the frame you want to use as the icon.

Use `process_2d_asset` for recoloring.
For a single icon from a sheet, crop the verified frame before changing its hue.
Replace the example input paths with the selected PNG paths. Save outputs in the bound project.

`process_2d_asset`

```json
{"action":"recolor","preview":"item","source":"your_mods/star/.preview/original.png","crop":[0,0,22,26],"mode":"hue","targetColor":"#3366FF","out":"your_mods/star/.preview/star_v1.png"}
```

`process_2d_asset`

```json
{"action":"recolor","preview":"item","source":"your_mods/star/.preview/original.png","crop":[0,0,22,26],"mode":"hue","targetColor":"#9933FF","out":"your_mods/star/.preview/star_v2.png"}
```

## Item with an animated icon

An animated icon cycles through frames stacked vertically in one PNG.

For simple effects, animate a single approved icon.
For distinct poses, use [sprite sheets](../2d-sheet/SKILL.md).

For a new vertical item animation, add two transparent pixel rows after each frame.
For a Resource Pack, preserve the original layout and playback.

Use `process_2d_asset` to animate one approved PNG offline.

`process_2d_asset`

```json
{"action":"animate","preview":"item","source":"your_mods/star/.preview/star_v2.png","animation":"twinkle","frames":8,"duration":1,"out":"your_mods/star/.preview/star_loop.png"}
```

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

## Item art generation

Use AI-generated artwork only when the player explicitly requests AI image generation.

Follow [static images](../2d-static/SKILL.md) for AI-generated artwork.
Call `generate_2d_asset` after paid confirmation.

`generate_2d_asset`

```json
{"action":"generate","type":"image","preview":"item","reference":"your_mods/star/.preview/original.png","prompt":"Draw a purple star pendant with a short gold chain.","size":[32,32],"block":2,"out":"your_mods/star/.preview/star_v1.png"}
```

## Integrate item art

Use the exact vanilla key under `pack/Content/Images/` for a replacement.
Keep the original frame count and ticks per frame. Check inventory, held and dropped views.
For a code mod, put custom PNGs under `modder/assets/`. Check the texture path in the code.
An animated preview alone does not change playback in the game.

## Deliver the design card

Before delivery, check the finished icon against the player's requested item and design.
Direct reuse of an unchanged vanilla texture requires no Art Card.

Set `"preview":"item"` when generating, finishing, recoloring or animating an item icon.
The art tool returns the finished PNG and its HTML Art Card.
For an existing custom icon without a card, call `process_2d_asset` on the finished PNG.

`process_2d_asset`

```json
{"action":"preview","source":"your_mods/star/.preview/star_v1.png","preview":"item"}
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
