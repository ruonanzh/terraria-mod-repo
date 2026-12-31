---
name: 2d-static
description: Recolor an existing PNG or create and finish a new static image.
---

# Terraria static images

Follow [2D art](../2d-art/SKILL.md) for approval, integration and validation.

## Choose a reference

Compare the original images when several textures look similar.
Check the drawing code if the game uses them in different ways and the intended texture is unclear.

Example: compare four inventory slot backgrounds.

`find_game_asset`

```json
{
  "action":"preview",
  "keys":[
    "Images/Inventory_Back",
    "Images/Inventory_Back9",
    "Images/Inventory_Back10",
    "Images/Inventory_Back15"
  ]
}
```

Example: extract the selected background.

`find_game_asset`

```json
{"action":"extract","key":"Images/Inventory_Back"}
```

## Recolor offline

Use `map` for exact colors, `hue` to preserve shading or `gradient` for a new color ramp.
To recolor part of a sheet and keep its full size, use a same-size PNG mask.
Pixels with nonzero mask alpha select the area to recolor.
Use `crop` when you need a separate PNG of the rectangle.

Example: recolor the inventory slot background.

`process_2d_asset`

```json
{"action":"recolor","source":"<inventory_back_png>","mode":"map","map":{"#3F4197":"#7BE7BE"},"out":"your_mods/mint/.preview/slot_v1.png"}
```

Example: compare a second shade.

`process_2d_asset`

```json
{"action":"recolor","source":"<inventory_back_png>","mode":"map","map":{"#3F4197":"#45C99A"},"out":"your_mods/mint/.preview/slot_v2.png"}
```

`<inventory_back_png>` is the `item.png` returned by `find_game_asset`.

### Select a connected region

Pillow provides `ImageDraw.floodfill` for connected pixels.

Example: exclude a uniform ground region before selecting the colors to change.

```python
from PIL import Image, ImageDraw

im = Image.open("<source_png>").convert("RGBA")
ImageDraw.floodfill(im, (0, im.height - 1), (0, 0, 0, 0))
```

Choose a starting pixel inside the region you want to exclude.
Use the remaining pixels to prepare a mask.

## Optional finishing

Use pixel grid repair when the image has inconsistent pixel blocks.

Example: restore a 2 × 2 pixel grid.

`process_2d_asset`

```json
{"action":"pixelate","source":"your_mods/star/.preview/star_v1.png","out":"your_mods/star/.preview/star_v2.png"}
```

Use an inner outline when the silhouette needs more contrast.

Example: add an adaptive outline.

`process_2d_asset`

```json
{"action":"outline","source":"your_mods/star/.preview/star_v2.png","out":"your_mods/star/.preview/star_v3.png"}
```

Compare the results and keep the version that best fits the requested design.

## Generate a new static image

Follow [art approval](../2d-art/SKILL.md#agree-on-the-design) before generation.
Use `reference` for the game style. Add `playerRef` if the player supplied a design image.
Keep the approved inputs, raw PNG and request record. Use the actual returned output path.

To process the cached PNG offline, use the returned raw path as `source`. Keep the matching reference.

Use `preview_2d_asset` to review the finished PNG.

`preview_2d_asset`

```json
{
  "type": "image",
  "source": "your_mods/star/.preview/star_v3.png"
}
```
