---
name: 2d-drawing
description: After design approval, edit shapes and patterns on existing Terraria textures with a local script.
---

# Edit an existing texture

Follow [2D art](../2d-art/SKILL.md) for approval and packaging.
For color changes, use [recolor](../2d-static/SKILL.md#recolor-offline).

Start with the original PNG. Match its pixel grid, shading and outlines.
For a [sprite sheet](../2d-sheet/SKILL.md), edit only the requested cells.
Keep the canvas size, gaps and unrelated pixels unchanged.

Example: extract the default inventory slot.

`find_game_asset`

```json
{"action":"extract","key":"Images/Inventory_Back"}
```

Example: add a small sparkle inside the top left corner.
This texture uses 2 × 2 pixel blocks. Adapt the coordinates to the original PNG.

```python
from PIL import Image, ImageDraw

im = Image.open("<inventory_back_png>").convert("RGBA")
draw = ImageDraw.Draw(im)
draw.rectangle((8, 6, 9, 11), fill="#9CEBDF")
draw.rectangle((6, 8, 11, 9), fill="#9CEBDF")
draw.rectangle((8, 8, 9, 9), fill="#FFFFFF")
im.save("your_mods/mint/.preview/slot_v1.png")
```

Example: compare the edited slot with the original.

`preview_2d_asset`

```json
{"type":"image","source":"your_mods/mint/.preview/slot_v1.png","compareKey":"Images/Inventory_Back"}
```

Check the shape and the unchanged border. Use the selected PNG in the pack.

### Edit a sprite sheet

Example: brighten the center of the first Fallen Star frame. Each row has 24 visible pixels and a 2-pixel gap.

`find_game_asset`

```json
{"action":"extract","key":"Images/Item_75"}
```

```python
from PIL import Image

im = Image.open("<item_75_png>").convert("RGBA")
im.paste("#FFFFFF", (10, 10, 12, 12))
im.save("your_mods/star/.preview/star_v1.png")
```

`preview_2d_asset`

```json
{"type":"image","source":"your_mods/star/.preview/star_v1.png","compareKey":"Images/Item_75"}
```

### Inspect one frame

Use the complete sheet for review.
Inspect individual frames when you need exact drawing coordinates.

Example: compare frame 3 of the Bunny.

`preview_2d_asset`

```json
{"type":"image","source":"your_mods/bunny/.preview/bunny_v1.png","compareKey":"Images/NPC_46","frame":3}
```

Example: locate the eyes in frame 2 of the Fallen Star.

`preview_2d_asset`

```json
{"type":"image","source":"your_mods/star/.preview/star_v1.png","key":"Images/Item_75","frame":2,"grid":true}
```

Use the reported source rectangle and cell size to map grid coordinates to the PNG.
In this example, cell (5, 7) starts at PNG pixel (10, 66).

### Repair the pixel grid

If the preview reports a grid warning, try `pixelate` on a copy. Use the original key for a known sheet layout.

`process_2d_asset`

```json
{"action":"pixelate","source":"your_mods/star/.preview/star_v1.png","key":"Images/Item_75","out":"your_mods/star/.preview/star_v2.png"}
```

`preview_2d_asset`

```json
{"type":"animated_item","source":"your_mods/star/.preview/star_v2.png","key":"Images/Item_75"}
```

Compare the frames and small details. Keep the version that fits the request.
