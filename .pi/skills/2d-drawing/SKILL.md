---
name: 2d-drawing
description: Edit shapes and patterns on existing Terraria textures with a local script.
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
