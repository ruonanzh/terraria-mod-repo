---
name: 2d-static
description: Recolor, generate, process or check a single Terraria PNG against its original.
---

# Terraria static images

Follow [2D art](../2d-art/SKILL.md) for approval, integration and validation.

## Choose a reference

Use `find_game_asset` to search by key or name. Preview the returned IDs for selection only.
Check the source and extract the original size PNG. Measure and sample colors from that PNG.
Use `inspect_game_api` and `inspect_game_code` to verify the installed build, loading key, registration and draw calls.
Record the canvas, sampled rectangles, grid origin, pixel block size, anchor, flips, layers and related files.
If the grid is mixed or uncertain, verify the pixel size in the drawing code. Set `block` to the verified integer before generation or resampling.

Use `generate_2d_asset` with the bound `modDir`, `type=static` and the same-slot `reference` for one image.
Use `type=item` for a static item.
Use `action=refs` to inspect the reference before choosing the composition and palette.
For color changes, use `action=recolor` on the original PNG.
Use `mode=map` for exact color replacements.
Use `mode=hue` to change colors while preserving shading.
Use `mode=gradient` to apply a new color ramp.
Use a mask to restrict the edit to selected areas.
For an existing candidate, go directly to `action=check`.

## Generate only on request

Use the player's palette or the approved design palette. Confirm a representative pose before making variations.
If the intended image is unclear, ask which image to use.
Send a short English prompt to Ark. Describe the subject, direction and action.
The tool adds framing, shading, pixel scale, margins and numbered references. Do not repeat these clauses.

- Image generation uses the enlarged full original as image 1. For static art the palette is image 2.
- The optional mask comes next. The optional playerRef follows the mask, or becomes image 3 without a mask.
- With `pose=true` and playerRef, the approved design is image 2. The palette is image 3, followed by any mask.
- Use a native-size PNG mask with nontransparent blocks only where changes are allowed.

For `action=generate`, supply a new preview name, prompt and palette. Wait for confirmation before the tool sends the paid request.
On refusal or cancellation, stop the request. Keep any job ID and check the outcome before another submission.
Keep approved inputs, attachment order, prompt, request settings, job ID and raw PNG under the bound project's `.preview/`.
Never save credentials. If generation is unavailable, use an approved local image or report the missing input.

## Process and review

For static images, `action=generate` automatically prepares the reference, generates the artwork, restores the original pixel scale and returns a comparison preview.

Use `action=process` to reprocess a cached source without another paid generation.
For a matching cached job, omit `geometry`. The tool reuses the saved settings. If the canvas differs, verify the crop in raw PNG pixels.

Review the result against the original at native size. Check the silhouette, shading, pixel scale, transparency and animation consistency.
Check that unselected pixels and empty cells remain unchanged.

If the result needs correction, reuse the cached source. Follow the reported NEXT when processing is blocked.

Use `action=check` for an existing or manually edited PNG.

## Local examples

Use fresh names of 1 to 100 letters, digits, underscores or hyphens.

Replace every value in angle brackets before calling `generate_2d_asset`.
Use workspace-relative paths for files in the bound mod directory. For extracted originals, use the PNG path returned by `find_game_asset`.

| Placeholder | Value |
| --- | --- |
| `your_mods/<mod_directory_name>` | The bound mod directory. |
| `<reference_png>` | The extracted original for the selected slot. Reuse it for recolor and check. To process the cached PNG offline, use the exact original from the generation call. |
| `<recolor_name>` | A fresh name for the recolor. |
| `<source_color>` | A visible `#RRGGBB` color from the `palette` returned by refs. |
| `<target_color>` | The approved replacement color in `#RRGGBB` format. |
| `<mask_png>` | A native-size mask prepared for the selected region of the original. |
| `<check_name>` | A fresh name for the comparison. |
| `<finished_png>` | The recolor call's `path` or the finished candidate PNG to check. |
| `<retry_name>` | A fresh name for the retry. Keep the first result. |
| `<raw_png>` | The `raw` PNG path returned by the call that generated the static image. |

```json
{"action":"refs","type":"static","modDir":"your_mods/<mod_directory_name>","reference":"<reference_png>"}
```

```json
{"action":"recolor","type":"static","modDir":"your_mods/<mod_directory_name>","reference":"<reference_png>","name":"<recolor_name>","mode":"map","map":{"<source_color>":"<target_color>"},"mask":"<mask_png>"}
```

```json
{"action":"recolor","type":"static","modDir":"your_mods/<mod_directory_name>","reference":"<reference_png>","out":"your_mods/<mod_directory_name>/.preview/slot_v1.png","mode":"map","map":{"#3F4197":"#7BE7BE"}}
```

```json
{"action":"recolor","type":"static","modDir":"your_mods/<mod_directory_name>","reference":"<reference_png>","out":"your_mods/<mod_directory_name>/.preview/slot_v2.png","mode":"map","map":{"#3F4197":"#45C99A"}}
```

```json
{"action":"check","type":"static","modDir":"your_mods/<mod_directory_name>","reference":"<reference_png>","name":"<check_name>","source":"<finished_png>"}
```

To generate a new static image, adapt the [item example](../2d-item/SKILL.md) to the confirmed request and palette.

Process the cached PNG offline with the same reference and the raw PNG returned by `action=generate`.

```json
{"action":"process","type":"static","modDir":"your_mods/<mod_directory_name>","reference":"<reference_png>","name":"<retry_name>","source":"<raw_png>"}
```

Keep the comparison and card separate from the game PNG.
