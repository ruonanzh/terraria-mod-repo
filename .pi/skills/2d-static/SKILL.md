---
name: 2d-static
description: Recolor an existing PNG or create and finish a new static image.
---

# Terraria static images

Follow [2D art](../2d-art/SKILL.md) for approval, integration and validation.

## Choose a reference

Use `find_game_asset` to search by key or name. Preview the returned IDs for selection only.
Check the source and extract the original size PNG. Measure and sample colors from that PNG.
Use `inspect_game_api` and `inspect_game_code` to verify the installed build, loading key, registration and draw calls.
Record the canvas, sampled rectangles, grid origin, pixel block size, anchor, flips, layers and related files.
If the grid is mixed or uncertain, verify the pixel size in the drawing code. Set `block` to the verified integer before generation or resampling.

## Recolor offline

Use `process_2d_asset`. Use `map` for exact colors, `hue` to preserve shading or `gradient` for a new color ramp.
Use a same-size PNG mask to select pixels. Use `crop` for a single rectangle.
Replace the example paths and colors with the bound project and the selected original.

```json
{"action":"recolor","source":"your_mods/mint/.preview/original.png","mode":"map","map":{"#3F4197":"#7BE7BE"},"out":"your_mods/mint/.preview/slot_v1.png"}
```

```json
{"action":"recolor","source":"your_mods/mint/.preview/original.png","mode":"map","map":{"#3F4197":"#45C99A"},"out":"your_mods/mint/.preview/slot_v2.png"}
```

## Generate a new static image

Use `generate_2d_asset` after design approval. Confirm each paid request separately.
Describe the subject and pose. Use `reference` for style and `playerRef` for the player's design.
Keep the approved inputs, raw PNG and request record. Use the actual returned output path.

```json
{"action":"generate","type":"image","preview":"item","reference":"your_mods/star/.preview/original.png","prompt":"Draw a purple star pendant with a short gold chain.","size":[32,32],"block":2,"out":"your_mods/star/.preview/star_v1.png"}
```

To process the cached PNG offline, use the returned raw path as `source`. Keep the matching reference.

```json
{"action":"finish","type":"image","preview":"item","source":"<raw_png>","reference":"<reference_png>","out":"your_mods/star/.preview/star_v2.png"}
```

Review the result at native size. Check shading, silhouette, transparency, pixel scale and unchanged regions.
