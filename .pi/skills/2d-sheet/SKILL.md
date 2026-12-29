---
name: 2d-sheet
description: Measure a Terraria sprite sheet, map replacement frames or preview layered sprites.
---

# Terraria sprite sheets

Follow [2D art](../2d-art/SKILL.md) for approval, integration and validation.

## Compare sprite sheets

Example: browse helmet designs.

`find_game_asset`

```json
{"action":"preview","type":"Armor_Head","singleFrame":true}
```

Example: compare selected helmets.

`find_game_asset`

```json
{
  "action":"preview",
  "keys":["Images/Armor_Head_1","Images/Armor_Head_2","Images/Armor_Head_3"],
  "singleFrame":true
}
```

Example: compare the complete Guide sheets.

`find_game_asset`

```json
{
  "action":"preview",
  "keys":["Images/TownNPCs/Guide_Default","Images/TownNPCs/Shimmered/Guide_Default"]
}
```

Example: extract both sheets for recoloring.

`find_game_asset`

```json
{
  "action":"batch",
  "keys":["Images/TownNPCs/Guide_Default","Images/TownNPCs/Shimmered/Guide_Default"]
}
```

Read `items` in the returned manifest to get the PNG paths.

## Check the original layout

Example: check the Dark Caster animation.

`find_game_asset`

```json
{"action":"info","key":"Images/NPC_32"}
```

Use the known frame layout when available.

A representative frame helps you choose a texture. It does not describe the complete sheet.

Check `inspect_game_api` or `inspect_game_code` when the layout or draw call is unclear. Do not infer the frame count from the image shape.

For a Resource Pack, preserve the complete sheet, frame order and gaps.

## Assemble locally

Use a local script from the workspace root. Import `decodePng` and `encodePng` from `.pi/lib/art-png.ts`.
Use `cut` from `.pi/lib/battle-art.ts` to extract a rectangle in PNG pixels.
For existing layouts, `.pi/lib/battle-art-tool.ts` exports `assemble`. Check the layout against the draw calls.
Keep the original intact. Write a new PNG in the bound project and compare changed cells and gaps.

Item_75 has eight cells. Each cell is 22 by 26 pixels. The visible area is 22 by 24.
With a 26-pixel stride, cell 3 begins at y=78. Preserve the two gap rows.
For layered previews, composite from back to front. For an approved client test, check timing, dyes, alignment and occlusion.
