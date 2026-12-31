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

A sprite sheet can contain styles, directions, states or animation frames.
Use `image` to inspect the sheet.
Use `animation` for frames that play in sequence.

The preview can wrap complete styles or frames into rows.
Keep the original sheet layout when editing.

Example: compare all Work Bench styles in a draft.

`preview_2d_asset`

```json
{"type":"image","source":"your_mods/teal/.preview/workbenches_v1.png","compareKey":"Images/Tiles_18"}
```

Example: compare the complete Guide animation sheet in a Resource Pack.

`preview_2d_asset`

```json
{"type":"image","source":"your_mods/forest/pack/Content/Images/TownNPCs/Guide_Default.png"}
```

Example: each row of the planter box sheet represents a different style.
The columns represent different connections.

`preview_2d_asset`

```json
{"type":"image","source":"<tiles_380_png>"}
```

Example: compare three herb growth stages.
Each sheet contains different herb species.

`find_game_asset`

```json
{"action":"preview","keys":["Images/Tiles_82","Images/Tiles_83","Images/Tiles_84"]}
```

Example: check the Dark Caster animation.

`find_game_asset`

```json
{"action":"info","key":"Images/NPC_32"}
```

Use the layout returned by `find_game_asset`.

`frameWidth` and `frameHeight` describe the sampled rectangle.
`strideY` is the distance between frame starts.

A representative frame helps you choose a texture. It does not describe the complete sheet.

For food, follow the three state layouts in [item art](../2d-item/SKILL.md#item-as-food-in-the-game).
Do not infer the frame count from the image shape.

Cells can represent animation frames, states, variants or layers.
For example, a moon sheet contains phases and a flame ring sheet contains layers.

If the requested edit depends on an unknown frame layout,
use [Game Inspector](../game-inspector/SKILL.md).

For an example, see [custom drawing rules](../2d-tile/SKILL.md#check-custom-drawing-rules).

For a Resource Pack, preserve the complete sheet, frame order and gaps.

## Edit part of a sprite sheet

Use the original sheet coordinates to read and write pixels.
Use frame-relative coordinates to select a part within each frame.

Example: make a clothing mask for a vertical sprite sheet.
Use the frame stride and height from the original layout.
Adapt the clothing selection to the sprite.

```python
for y in range(image.height):
    frame_y = y % stride_y
    if frame_y >= frame_height:
        continue

    for x in range(image.width):
        pixel = image.getpixel((x, y))
        if is_clothing(x, frame_y, pixel):
            mask.putpixel((x, y), (255, 255, 255, 255))
```

Use the mask with [recolor](../2d-static/SKILL.md#recolor-offline).

## Assemble locally

Use a local script from the workspace root. Import `decodePng` and `encodePng` from `.pi/lib/art-png.ts`.
Use `cut` from `.pi/lib/battle-art.ts` to extract a rectangle in PNG pixels.
For existing layouts, `.pi/lib/battle-art-tool.ts` exports `assemble`. Check the draw calls if the layout is unclear.
Keep the original intact. Write a new PNG in the bound project and compare changed cells and gaps.

Item_75 has eight cells. Each cell is 22 by 26 pixels. The visible area is 22 by 24.
With a 26-pixel stride, cell 3 begins at y=78. Preserve the two gap rows.
Example: [replace one Fallen Star frame](../../../reference/art/replace-frames.mjs) and keep the other seven frames unchanged.

```js
const sheet = {
  columns: 1,
  rows: 8,
  step: [22, 26],
  sample: [22, 24],
  mapping: [{ to: 3, source: "frame_3.png" }]
}

const result = assemble("item_sheet", sheet, original, undefined, loadPng)
```

Use the original PNG as the base. Adapt the mapping to the requested frames.
Keep the other cells, gaps and unrelated styles unchanged.

For layered previews, combine the layers from back to front.

## Preview an animation

Use `animation` to compare the frames and create an Art Card.
Long animations can wrap into rows.
The Art Card plays the selected actions.

Example: compare both sets of Dark Caster poses.
These groups help you inspect the sheet. Terraria selects a pose from movement, AI and form.

`preview_2d_asset`

```json
{"type":"animation","source":"your_mods/ice/.preview/caster_v1.png","key":"Images/NPC_32","actions":{"Normal":[0,1,2],"Alternate":[3,4,5]}}
```

Example: preview the Guide's walking frames.

`preview_2d_asset`

```json
{"type":"animation","source":"your_mods/forest/.preview/guide_v1.png","key":"Images/TownNPCs/Guide_Default","actions":{"Standing":[0],"Walking":[2,3,4,5,6,7,8,9,10,11,12,13,14,15]}}
```

Example: preview a custom vertical sprite sheet.

`preview_2d_asset`

```json
{"type":"animation","source":"your_mods/forest/.preview/fox_v1.png","frames":8,"duration":0.8}
```

Example: check the bottom margin of a standing character.

`preview_2d_asset`

```json
{"type":"on_ground","source":"your_mods/forest/.preview/guide_v1.png","key":"Images/TownNPCs/Guide_Default","frame":0}
```

Check the requested movement. Sheet order can differ from the sequence in the game.
Share the Animation Art Card and the finished sprite sheet.

## Optional video generation

For a requested AI video, follow [art approval](../2d-art/SKILL.md#agree-on-the-design).
Use the approved first frame. Check that the sprite has no pixels that match the magenta background key.

Example: generate a walk cycle.

`generate_2d_asset`

```json
{"action":"generate","type":"video","reference":"your_mods/walk/.preview/first.png","prompt":"Walk in place with alternating heel strikes.","out":"your_mods/walk/.preview/walk_v1.mp4"}
```

Save the task ID. Resume a pending job with the same ID and destination.
Do not submit the request again if the result is unknown.

`generate_2d_asset`

```json
{"action":"resume","type":"video","taskId":"<task_id>","out":"your_mods/walk/.preview/walk_v1.mp4"}
```

Example: extract selected frames offline. Frame numbers start at zero.

`generate_2d_asset`

```json
{"action":"finish","type":"video","taskId":"<task_id>","frames":[21,23,25]}
```

Check the silhouettes and the loop.
For `NO_SILHOUETTE_MOTION`, try a different interval in the saved video.
For `CHROMA_FRINGE`, check the edges against the approved colors.
Map the selected frames to the original action cells. Preserve other cells and gaps.
