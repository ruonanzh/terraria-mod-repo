---
name: 2d-art
description: Choose a Terraria pixel art workflow for a texture specification, recolor, new design or visual check. Review and integrate approved artwork.
---

# Terraria pixel art

Read [mod-creator](../mod-creator/SKILL.md) first.

Use existing game art to implement and test gameplay by default. Create new art only when the player explicitly requests it.
For a specification question, give the resource key, pixel dimensions and a matching original sample. Stop without creating a project.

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

## Choose a tool

Use `find_game_asset` to extract originals. Use `process_2d_asset` for offline recoloring and item animation.
Use `generate_2d_asset` for requested AI artwork, offline finishing of generated files and video recovery.
For custom layouts, use local scripts with the PNG helpers in [sprite sheets](../2d-sheet/SKILL.md).
Use the same selected PNG for scene previews and packaging.

## Agree on the design

For a mod change, follow the proposal and confirmation rules in mod-creator.
Keep drafts in the bound project's `.preview/` directory. Use only extracted originals and offline tools for proposal images.
If the change requires a proposal, show the proposal to the player. Wait for the player's confirmation before implementation or paid generation.

Reuse the player's approved artwork and palette. If the intended image is unclear, ask which image to use.
Record the reference, silhouette, identifying colors and facing in `.preview/`.
Show one representative pose and get the player's approval before making variations.

Wait for separate confirmation of each paid request. On refusal or cancellation, stop.
Keep any job ID and verify the outcome before another submission. Never save credentials.
For local corrections, reuse the cached PNG offline. If processing is blocked, follow the reported NEXT.
If generation is unavailable, use an approved local image or report the missing input.

## Review the artwork

Compare the result with the original at native size. Check silhouette, shading, pixel scale and transparency.
For animations, check transitions and the loop. Verify that untouched regions and empty cells remain unchanged.
For tool-created art, link the finished PNG and any Art Card returned for the selected version.
Use [mod-page](../mod-page/SKILL.md) for annotations and revisions.
Keep the previous valid result until the revision passes.

## Integrate and test

Package only approved game files. Keep comparisons and working files in `.preview/`.

- For a vanilla Resource Pack, match the original key, case and dimensions under `pack/Content/`.
- For a new texture or custom drawing, put the PNG under `src/<InternalName>/`. Verify the tModLoader texture binding in code.

For a new or changed item that uses a vanilla texture directly, follow [item art](../2d-item/SKILL.md).
Use only the files returned for the selected design. Direct reuse of vanilla art requires no Art Card.

Run `validate_mod` and follow [mod-creator](../mod-creator/SKILL.md) for testing and delivery.
Check loading, the affected view, an unchanged case and restoration after disabling the change.
If the client differs from the preview, verify the packaged path and drawing code. Restore the previous result if the revision fails.
Report build and server evidence separately from client observations. Include log or screenshot paths and list pending visual checks.
