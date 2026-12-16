---
name: 2d-art
description: Read mod-creator first. Choose Terraria texture references, recolor a single PNG, generate pixel art on request or check an existing replacement.
---

# Terraria pixel art

Read [mod-creator](../mod-creator/SKILL.md) first.

Use existing game art to implement and test gameplay by default. Create new art only when the player explicitly requests it.

For a specification question, give the resource key, pixel dimensions and a matching original sample. Stop there.
For a mod change, follow the proposal and confirmation steps in [mod-creator](../mod-creator/SKILL.md).
Use a Resource Pack for a vanilla replacement. Use tModLoader for new content or custom drawing.

## Choose a route

Use this guide alone for a single recolor. For a specialized request, open the matching entry.

- [Items](../2d-item/SKILL.md) for static icons, animation and food states.
- [Enemies and critters](../2d-npc/SKILL.md) for shared poses.
- [Town NPCs](../2d-town-npc/SKILL.md) for residents, town pets, variants and walk videos.
- [Projectiles](../2d-projectile/SKILL.md) for following pets and rotating sprites.
- [Equipment](../2d-equipment/SKILL.md) for removable clothing.
- [Hair](../2d-hair/SKILL.md) for normal and hat styles.
- [Player skin](../2d-player-skin/SKILL.md) for shared base parts.

## Choose a reference

Use `find_game_asset` to search by key or name. Preview the returned IDs for selection only.
Check the source and extract the original size PNG. Measure and sample colors from that PNG.
Use `inspect_game_api` and `inspect_game_code` to verify the installed build, loading key, registration and draw calls.
Record the canvas, sampled rectangles, grid origin, pixel block size, anchor, flips, layers and related files.
For sheets, map each state to its frame, stride and visible area. Never infer frame count from aspect ratio.

Use `generate_2d_asset` with the bound `modDir`, `type=static` and the same-slot `reference` for one image.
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
- Use a native-size PNG mask with nontransparent blocks only where changes are allowed. Apply it again during local processing.

Use `action=generate` with a new preview name, prompt and palette. Wait for the paid request confirmation.
On refusal or cancellation, stop the request. Keep any job ID and check the outcome before another submission.
Keep approved inputs, attachment order, prompt, request settings, job ID and raw PNG under the bound project's `.preview/`.
Never save credentials. If generation is unavailable, use an approved local image or report the missing input.

## Convert and inspect

Use `action=process` with a new name and the cached source for local changes. Reuse the raw image for crops, palette edits and previews.
Only a fresh generation needs another paid confirmation. Follow the reported NEXT if processing is blocked.

1. Measure each active region separately. For a W by H original with g by g blocks, compare RGBA within visible blocks at the recorded origin. Ignore fully transparent blocks. Preserve semi-transparent edges and glow. For mixed or unknown grids, keep the original and check drawing code before conversion. Use `block=1` only for verified single-pixel art. Native recoloring can proceed without resampling. The tool aligns complete cells to the measured origin and preserves transparent padding.
2. Enlarge all reference frames by the same integer k. The model sees blocks of side g times k. Record padding and offsets. Remove padding using the actual returned dimensions. Divide the crop width by W/g and height by H/g. Both ratios must give the same integer. Correct the crop or layout if they disagree.
3. Quantize to the chosen palette. Reduce to logical size with unfake using nearest, no alignment and no elastic sampling. Quantize again. Repair edges at logical size and enlarge by g with nearest-neighbor sampling. Preserve unselected pixels. Skip conversion for a matching original.
4. For a single PNG, skip assembly. For sheets, retain empty cells and repeated references. Check all states that use a repaired frame.
5. Use `action=check` on the result. Compare the raw PNG, original and finished image at native size and integer zoom. Check dimensions, origin, block colors and sampled areas independently. Report the file and failing cell. Separate loading errors from visual issues such as flicker or uneven shading.

Show the preview and a separate file link. Use [mod-page](../mod-page/SKILL.md) for annotations and revisions.
Keep the previous valid result until the revision passes. Include only the approved game files in the package.
Follow mod-creator for validation and delivery. Check the affected view, an unchanged case and the original appearance after disabling the change. If a revision fails, restore the previous result.

## Local examples

Replace Spring with the bound project. Use workspace-relative paths inside that project or the extracted original PNG path as reference.
Use fresh names of 1 to 100 letters, digits, underscores or hyphens. Keep the same name to resume a video.
Use the source colors returned by refs. This example assumes a selected blue and a matching mask.

```json
{"action":"refs","type":"static","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/slot.png"}
```

```json
{"action":"recolor","type":"static","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/slot.png","name":"slot_green","mode":"map","map":{"#4466aa":"#448866"},"mask":"your_mods/Spring/.preview/rim.png"}
```

```json
{"action":"check","type":"static","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/slot.png","name":"slot_review","source":"your_mods/Spring/.preview/art-slot_green/result.png"}
```

For a generated image, pass its raw path as source. Copy the returned geometry exactly.
This example assumes a 20 by 26 reference enlarged 48 times. Replace the palette with the approved colors or GPL path.

```json
{"action":"process","type":"static","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/bottle.png","name":"bottle_small","source":"your_mods/Spring/.preview/art-bottle/raw.png","geometry":{"size":[20,26],"canvas":[960,1248],"crop":[0,0,960,1248],"scale":48},"palette":["#183644","#86e5ae","#ffffff"]}
```

If the raw image changed proportions, verify the actual crop [x,y,width,height] before supplying it instead of geometry.
Use the resulting path for check. Keep the comparison and card separate from the game PNG.

## Sheets

Use refs without sheet to measure pixels. Add sheet to inspect sampling. Confirm the build and template before assembly.
All cell numbers start at zero and run across rows. For an unknown build, use custom with verified columns, rows, step and sample.
Use action=assemble with sheet.mapping. Each to selects a unique destination in the original reference.
Use from for another cell in a matching sheet or crop for a source rectangle. Specify only one.
A mapping source overrides the shared source. Supply offset for a smaller patch. Transparent patch pixels replace existing pixels.
Use flip for horizontal reversal. Anchor records a point inside the destination. Position the pixels with offset.
For cumulative changes, include all approved mappings or start from the previous result.
Use action=check with the complete output as source, original reference and no mapping. Compare affected states and untouched gaps.
Custom states replace defaults. Add fps for animated previews of equal-size frames. Check real timing in the client.
For try-on, list layers from back to front. Use frame for the current sheet or source for a separate PNG.
Crop and offset must fit one step. Tint multiplies RGB for preview. Check actual dyes in the client.

## Tiles and furniture

Check the placing item, tile registration, adjacency, direction, anchor, drop and style in code.
On Windows 1.4.6.2 build 27049944, Tiles_59 is 288 by 270. Check edges and gaps before recoloring.

```json
{"action":"refs","type":"static","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/Tiles_59.png","sheet":{"build":"1.4.6.2/27049944","template":"tile","columns":16,"rows":15,"step":[18,18],"sample":[16,16]}}
```

For the first chair pair in Tiles_15 (72 by 2038), region limits sampling to the selected style. Keep the full PNG.

```json
{"action":"refs","type":"static","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/Tiles_15.png","sheet":{"build":"1.4.6.2/27049944","template":"furniture","columns":2,"rows":2,"step":[18,18],"sample":[16,16],"rowHeights":[16,18],"region":[0,0,34,36],"states":[{"name":"left","frames":[0,2]},{"name":"right","frames":[1,3]}]}}
```

Compare adjacent and isolated placements, both directions, world reload and recovered item counts.
If a cell is misplaced, repair its mapping and verify neighboring styles again.
