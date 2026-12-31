---
name: 2d-art
description: Choose a Terraria pixel art workflow for a texture specification, recolor, new design or visual check. Review and integrate approved artwork.
---

# Terraria pixel art

Follow [mod creation](../mod-creator/SKILL.md) for planning, confirmation and delivery.
Reuse game art by default. For color changes, recolor the original texture.
Create new artwork only when the player requests it.
For a specification question, give the key, dimensions and an original sample without creating a project.

## Use player images

Use the original attachment file.
The image shown in chat may have a different size or format.

Example: inspect an attached PNG before a project is bound.

`preview_2d_asset`

```json
{
  "type": "image",
  "source": "<player_attachment_path>"
}
```

After binding the project, use `preview_2d_asset` to inspect
and save the original PNG.

Example: save a player-supplied sprite sheet.

`preview_2d_asset`

```json
{
  "type": "image",
  "source": "<player_attachment_path>",
  "out": "your_mods/star/.preview/player_fox.png"
}
```

Use the returned PNG path for subsequent artwork and revisions.
Keep the original PNG unchanged.

## Choose a route

Choose by what the player sees. Use the game tables and the original PNG first.
Check the drawing code when the asset, layout or shared use is unclear.

- [Items](../2d-item/SKILL.md) for new or changed items, including items that reuse game art.
- [Tiles, furniture and walls](../2d-tile/SKILL.md) for furniture, terrain blocks, grass and background walls. Use Items for inventory icons.
- [Enemies, critters and bosses](../2d-npc/SKILL.md) for NPC sprites, parts and phases.
- [Town NPCs](../2d-town-npc/SKILL.md) for residents, town pets, heads, variants and walk cycles.
- [Projectiles](../2d-projectile/SKILL.md) for projectile sprites, pets, minions and sentries.
- [Equipment](../2d-equipment/SKILL.md) for sprites displayed on the player when equipped.
- [Mounts](../2d-mount/SKILL.md) for mount layers and riding previews.
- [Hair](../2d-hair/SKILL.md) for normal and under-hat styles.
- [Player skin](../2d-player-skin/SKILL.md) for shared base parts.
- [Interface textures](../2d-ui/SKILL.md) for inventory slots, resource bars, cursors, menus and minimap frames.
- [Environment textures](../2d-environment/SKILL.md) for backgrounds, skies, weather, liquids and visual effects.

For other artwork, use [static images](../2d-static/SKILL.md) to recolor, generate or check a single image.
Use [sprite sheets](../2d-sheet/SKILL.md) when the game samples multiple cells from one PNG.

## Find game assets

Use [game data](../../../docs/game-data/INDEX.md) to look up game IDs, names and related textures.

For a Resource Pack, find the original texture that the player wants to change. Keep its resource key, dimensions and frame layout.

For a new design, choose a vanilla texture with a similar shape and use.

Example: find a wooden chair.

`find_game_asset`

```json
{"action":"search","query":"Wooden Chair"}
```

Example: find a texture by game ID.

`find_game_asset`

```json
{"action":"search","type":"Item","query":"75"}
```

Example: extract a known texture.

`find_game_asset`

```json
{"action":"extract","key":"Images/Item_75"}
```

Example: find a texture in a Workshop resource pack.

`find_game_asset`

```json
{
  "action":"search",
  "source":"<workshop_item_id>",
  "query":"Fallen Star"
}
```

## Choose a tool

For a single extraction, use the returned `item.png` path. For a batch, read `items` in the returned manifest.
Use `process_2d_asset` for recoloring, optional pixel grid repair, outlines and item animation.
Use `preview_2d_asset` to inspect original or finished artwork.
You can preview original textures before binding a project.
Use `generate_2d_asset` only when the player requests AI artwork.

For a Resource Pack, preserve the canvas, frame layout, gaps and unrelated sprites.
For custom layouts, use local scripts with the PNG helpers in [sprite sheets](../2d-sheet/SKILL.md).
Use the same selected PNG for scene previews and packaging.

Example: inspect the original Roasted Duck before planning a replacement.

`preview_2d_asset`

```json
{"type":"food","source":"<roasted_duck_png>","key":"Images/Item_4032"}
```

## Agree on the design

Identify the original textures, the requested changes and what must stay unchanged.
Check game behavior when it affects the proposed design.

Show existing artwork or player attachments in the proposal. Describe new artwork in text.

Wait for design confirmation before creating or changing art.
Work out pixel-level edits, masks and palette changes after confirmation.

Example: the player wants white porcelain planter boxes with blue flowers.

Before confirmation, identify the planter box texture and the separate herb textures.
Describe the new colors and pattern. Explain which parts will keep their original colors.

After confirmation, select the pixels to change and make the new pattern.

Reuse approved artwork. Ask which image to use if the choice is unclear.
For a requested video, get the player's approval for the first frame before submission.
Correct errors within the agreed design without another design review.

Wait for separate confirmation of each paid request. On refusal or cancellation, stop.
Keep any job ID and verify the outcome before another submission. Never save credentials.
For local corrections, reuse the cached PNG offline. If processing is blocked, follow the reported NEXT.
If generation is unavailable, use an approved local image or report the missing input.

## Review the artwork

Compare the artwork with the player's request.
For a replacement, compare the finished PNG with the original vanilla texture.
Use `image` to inspect a PNG or sprite sheet.
The preview can arrange long sheets into rows.
Use the original PNG for pixel coordinates.

Use the relevant scene preview to see the replacement in context.
For a draft, use `compareKey` with `image`.
For other previews, use `key` or the furniture `itemId`.

Example: compare an inventory slot with the vanilla texture.

`preview_2d_asset`

```json
{
  "type":"image",
  "source":"your_mods/mint/.preview/slot_v1.png",
  "compareKey":"Images/Inventory_Back"
}
```

Example: inspect a replacement in a Resource Pack.

`preview_2d_asset`

```json
{
  "type":"image",
  "source":"your_mods/mint/pack/Content/Images/Inventory_Back.png"
}
```

Example: compare a replacement with the original Dark Caster.

`preview_2d_asset`

```json
{"type":"animation","source":"your_mods/forest/pack/Content/Images/NPC_32.png"}
```

Example: compare a draft before packaging.

`preview_2d_asset`

```json
{"type":"animation","source":"your_mods/forest/.preview/caster_v1.png","key":"Images/NPC_32"}
```

Check the original dimensions and the zoom shown in the preview.

Check that each requested change appears in the intended frames and variants.
Keep unrelated regions and empty cells unchanged.
For animations, check transitions and the loop.
Use [mod-page](../mod-page/SKILL.md) for annotations and revisions.
Keep the previous valid result until the revision passes.

## Integrate and test

Package only approved game files. Keep comparisons and working files in `.preview/`.

- For a vanilla Resource Pack, match the original key, case and dimensions under `pack/Content/`.
- For a new texture or custom drawing, put the PNG under `modder/assets/`. Verify the texture path in code.

For items, follow [item art](../2d-item/SKILL.md). Use the selected PNG in the final package.
Follow [mod creation](../mod-creator/SKILL.md#validate-and-deliver) for validation, authorized tests and delivery.
If the game differs from the preview, check the resource key and the sampled region.
