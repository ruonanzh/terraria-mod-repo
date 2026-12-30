---
name: 2d-art
description: Choose a Terraria pixel art workflow for a texture specification, recolor, new design or visual check. Review and integrate approved artwork.
---

# Terraria pixel art

Read [mod-creator](../mod-creator/SKILL.md) first.

Use existing game art for gameplay by default. Create new art only when the player explicitly requests it.
For a specification question, give the resource key, pixel dimensions and a matching original sample. Stop without creating a project.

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

Choose by what the player sees. Check the drawing code if ownership is unclear.

- [Items](../2d-item/SKILL.md) for new or changed items, including items that reuse game art.
- [Tiles and furniture](../2d-tile/SKILL.md) for sprites displayed in the world after placement. Use Items for their inventory icons.
- [Enemies and critters](../2d-npc/SKILL.md) for poses shared across animation states.
- [Town NPCs](../2d-town-npc/SKILL.md) for residents, town pets, heads, variants and walk cycles.
- [Projectiles](../2d-projectile/SKILL.md) for following pets and rotating sprites drawn as projectiles.
- [Equipment](../2d-equipment/SKILL.md) for sprites displayed on the player when equipped.
- [Hair](../2d-hair/SKILL.md) for normal and under-hat styles.
- [Player skin](../2d-player-skin/SKILL.md) for shared base parts.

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

Use the extracted `item.png` as the original texture.

Use `generate_2d_asset` for requested AI artwork.
Use `process_2d_asset` for recoloring, optional pixel grid repair, outlines and item animation.
Use `preview_2d_asset` to inspect artwork or create an Art Card.

For a Resource Pack, preserve the original canvas, frame layout and transparent gaps. Keep unrelated sprites unchanged.
For custom layouts, use local scripts with the PNG helpers in [sprite sheets](../2d-sheet/SKILL.md).
Use the same selected PNG for scene previews and packaging.

## Agree on the design

For a mod change, follow the proposal and confirmation rules in mod-creator.
Keep drafts in the bound project's `.preview/` directory. Show only existing artwork or player images in a proposal.
If the change requires a proposal, show the proposal to the player. Wait for the player's confirmation before implementation or paid generation.

Reuse the player's approved artwork and palette. If the intended image is unclear, ask which image to use.
Record the reference, silhouette, identifying colors and facing in `.preview/`.
Show one representative pose and get the player's approval before making variations.

Wait for separate confirmation of each paid request. On refusal or cancellation, stop.
Keep any job ID and verify the outcome before another submission. Never save credentials.
For local corrections, reuse the cached PNG offline. If processing is blocked, follow the reported NEXT.
If generation is unavailable, use an approved local image or report the missing input.

## Review the artwork

Compare the artwork with the player's request.
For a replacement, compare the finished PNG with the original vanilla texture.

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
For animations, check transitions and the loop. Verify that untouched regions and empty cells remain unchanged.
Use [mod-page](../mod-page/SKILL.md) for annotations and revisions.
Keep the previous valid result until the revision passes.

## Integrate and test

Package only approved game files. Keep comparisons and working files in `.preview/`.

- For a vanilla Resource Pack, match the original key, case and dimensions under `pack/Content/`.
- For a new texture or custom drawing, put the PNG under `modder/assets/`. Verify the texture path in code.

For a new or changed item that uses a vanilla texture directly, follow [item art](../2d-item/SKILL.md).
Use only the files returned for the selected design.

Run `validate_mod` and follow [mod-creator](../mod-creator/SKILL.md) for testing and delivery.
For an approved client test, check loading, the affected view, an unchanged case and restoration after disabling the change.
If the client differs from the preview, verify the packaged path and drawing code. Restore the previous result if the revision fails.
Report build and server evidence separately from client observations. Include log or screenshot paths and list pending visual checks.
