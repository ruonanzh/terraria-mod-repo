---
name: 2d-environment
description: Replace Terraria backgrounds, skies, weather, liquids, waterfalls and visual effects.
---

# Environment textures

Follow [2D art](../2d-art/SKILL.md) for approval and packaging.
Use [environment textures](../../../docs/game-data/environment.tsv) to find related images.

For terrain blocks, grass and background walls, see [tiles](../2d-tile/SKILL.md).

Reuse vanilla textures and [recolor](../2d-static/SKILL.md#recolor-offline) them by default.

## Backgrounds

Terraria draws several background layers at different speeds.
Some styles share the same mountains or trees.

Example: compare the five layers of Forest style 1.

`find_game_asset`

```json
{
  "action": "preview",
  "keys": [
    "Images/Background_7",
    "Images/Background_8",
    "Images/Background_50",
    "Images/Background_51",
    "Images/Background_52"
  ]
}
```

Example: give one tree layer an autumn palette.

`process_2d_asset`

```json
{
  "action": "recolor",
  "source": "<background_50_png>",
  "mode": "gradient",
  "gradient": ["#512918", "#B84D20", "#F2A83D", "#FFE7A0"],
  "out": "your_mods/autumn/.preview/trees_v1.png"
}
```

Keep the differences in brightness between distant and nearby layers.
Some backgrounds use animated sprite sheets.
For example, `Images/Background_235` has four frames in a 2 × 2 grid.

## Sky and weather

Terraria controls the position, movement and lighting of celestial objects and clouds.

Example: compare the sun, the solar eclipse and two cloud textures.

`find_game_asset`

```json
{
  "action": "preview",
  "keys": [
    "Images/Sun",
    "Images/Sun3",
    "Images/Cloud_0",
    "Images/Cloud_12"
  ]
}
```

Example: recolor all eight phases of one moon texture.

`process_2d_asset`

```json
{
  "action": "recolor",
  "source": "<moon_0_png>",
  "mode": "gradient",
  "gradient": ["#160E28", "#754EB0", "#D7B5FF", "#FFF1FF"],
  "out": "your_mods/violet/.preview/moon_v1.png"
}
```

The eight cells represent moon phases.
Terraria selects the phase and the moon texture separately.

## Liquids and waterfalls

Check the water style and its related textures.
Water and waterfall IDs can differ.

Example: extract the liquid textures for the Corruption.

`find_game_asset`

```json
{
  "action": "batch",
  "keys": [
    "Images/Misc/water_2",
    "Images/Liquid_2",
    "Images/LiquidSlope_2",
    "Images/Waterfall_3"
  ]
}
```

Keep the complete sheets.
Terraria selects different regions for surfaces, slopes and flowing water.

## Particles and effects

A texture can contain several particle types, random variants or layers.

Example: extract the shared particle sheet.

`find_game_asset`

```json
{"action":"extract","key":"Images/Dust"}
```

Use a mask to change only the requested particles.
For standard dust particles, each cell has an 8 × 8 image and a 10-pixel stride.

Example: recolor selected fire particles.

`process_2d_asset`

```json
{
  "action": "recolor",
  "source": "<dust_png>",
  "mask": "<fire_particle_mask_png>",
  "mode": "hue",
  "targetColor": "#49BFFF",
  "out": "your_mods/blue_fire/.preview/dust_v1.png"
}
```

## Check the drawing rules

Use [Game Inspector](../game-inspector/SKILL.md) if the texture layout or use is unclear.

Example: find the water animation offsets.

`inspect_game_code`

```json
{"action":"search","target":"_animationFrame * 80","context":4}
```

Example: check how Terraria draws the Inferno Potion effect.
It draws the three cells of `Images/FlameRing` as rotating layers.

`inspect_game_api`

```json
{"action":"decompile","target":"Terraria.Main","member":"DrawInfernoRings"}
```

## Preview the result

Use `image` to compare the complete replacement with the original.

Example: compare the moon phases.

`preview_2d_asset`

```json
{
  "type": "image",
  "source": "your_mods/violet/.preview/moon_v1.png",
  "compareKey": "Images/Moon_0"
}
```

Use [animation](../2d-sheet/SKILL.md#preview-an-animation) for a compatible animation sheet.
