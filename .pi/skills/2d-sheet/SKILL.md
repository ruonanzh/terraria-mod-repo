---
name: 2d-sheet
description: Measure a Terraria sprite sheet, map replacement frames or preview layered sprites.
---

# Terraria sprite sheets

Follow [2D art](../2d-art/SKILL.md) for approval, integration and validation.

## Measure the original

Use `find_game_asset` to search by key or name. Preview the returned IDs for selection only.
Check the source and extract the original size PNG. Measure and sample colors from that PNG.
Use `inspect_game_api` and `inspect_game_code` to verify the installed build, loading key, registration and draw calls.
Record the canvas, sampled rectangles, grid origin, pixel block size, anchor, flips, layers and related files.
For sheets, map each state to its frame, stride and visible area. Never infer frame count from aspect ratio.

Use `generate_2d_asset` with the bound `modDir` and the complete original as `reference`.
Use `action=refs` without `sheet` to measure pixels. Add `sheet` to inspect sampling. Confirm the build and template before assembly.
All cell numbers start at zero and run across rows. For an unknown build, use custom with verified columns, rows, step and sample.

## Assemble a sheet

Use action=assemble with sheet.mapping. Each to selects a unique destination in the original reference.
Use from for another cell in a matching sheet or crop for a source rectangle. Specify only one.
A mapping source overrides the shared source. Supply offset for a smaller patch. Transparent patch pixels replace existing pixels.
Use flip for horizontal reversal. Anchor records a point inside the destination. Position the pixels with offset.

For Item_75 on Windows 1.4.6.2 build 27049944, the eight frames have a stride of 26 pixels.
Replace only cell 3 and keep the gap rows unchanged.
Use fresh names of 1 to 100 letters, digits, underscores or hyphens.

Replace every value in angle brackets before calling `generate_2d_asset`.
Use workspace-relative paths for files in the bound mod directory. For extracted originals, use the PNG path returned by `find_game_asset`.

| Placeholder | Value |
| --- | --- |
| `your_mods/<mod_directory_name>` | The bound mod directory. |
| `<star_sheet_png>` | The complete original Item_75 sheet extracted for this build. |
| `<star_sheet_name>` | A fresh preview name for the assembled sheet. |
| `<glint_frame_png>` | One approved 22 by 24 replacement frame for cell 3, without gap rows. |

```json
{"action":"assemble","type":"item_sheet","modDir":"your_mods/<mod_directory_name>","reference":"<star_sheet_png>","name":"<star_sheet_name>","sheet":{"build":"1.4.6.2/27049944","template":"star","mapping":[{"to":3,"source":"<glint_frame_png>"}]}}
```

## Check the result

For cumulative changes, include all approved mappings or start from the previous result.
For an existing sheet, use action=check with the complete output as source, original reference and no mapping. Compare affected states and untouched gaps.
Custom states replace defaults. Add fps for animated previews of equal-size frames. Check real timing in the client.
For try-on, list layers from back to front. Use frame for the current sheet or source for a separate PNG.
Crop and offset must fit one step. Tint multiplies RGB for preview. Check actual dyes in the client.
