---
name: 2d-hair
description: Replace normal and under-hat hairstyles.
---

# Hair textures

Follow [2D art](../2d-art/SKILL.md) for approval and packaging.
Find the normal and under-hat sheets for the same style.

Example: compare both originals for hairstyle 1.

`find_game_asset`

```json
{"action":"preview","keys":["Images/Player_Hair_1","Images/Player_HairAlt_1"]}
```

[Recolor](../2d-static/SKILL.md#recolor-offline) the requested sheets. Keep each original width, 40 or 42 pixels.
Each sheet has 14 cells with a 56-pixel stride.
Body frames 0 through 6 use cell 0. Body frames 7 through 19 use cells 1 through 13.
The game can hide hair or draw only part of a cell.

Example: preview hairstyle 1 with the same hair color on both characters.

`preview_2d_asset`

```json
{"type":"wearable","source":"your_mods/hair/pack/Content/Images/Player_Hair_1.png"}
```

The character's hair color affects the result. Use `image` to compare the complete sheets.
If a hat clips the hair, check `PlayerDrawSet` and `PlayerDrawLayers`.
