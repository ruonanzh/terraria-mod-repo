---
name: 2d-sheet
description: Measure a Terraria sprite sheet, map replacement frames or preview layered sprites.
---

# Terraria sprite sheets

Follow [2D art](../2d-art/SKILL.md) for approval, integration and validation.

## Measure the original

Use `find_game_asset` to search by key or name. Preview the returned IDs for selection only.
Check the source and extract the original size PNG. Measure and sample colors from that PNG.
Use `inspect_game_api` and `inspect_game_code` to verify the loading key, registration and draw calls.
Record the canvas, sampled rectangles, grid origin, pixel block size, anchor, flips, layers and related files.
For sheets, map each state to its frame, stride and visible area. Never infer frame count from aspect ratio.

## Assemble locally

Use a local script from the workspace root. Import `decodePng` and `encodePng` from `.pi/lib/art-png.ts`.
Use `cut` from `.pi/lib/battle-art.ts` to extract a rectangle in PNG pixels.
For existing layouts, `.pi/lib/battle-art-tool.ts` exports `assemble`. Check the layout against the draw calls.
Keep the original intact. Write a new PNG in the bound project and compare changed cells and gaps.

Item_75 has eight cells. Each cell is 22 by 26 pixels. The visible area is 22 by 24.
With a 26-pixel stride, cell 3 begins at y=78. Preserve the two gap rows.
For layered previews, composite from back to front. For an approved client test, check timing, dyes, alignment and occlusion.
