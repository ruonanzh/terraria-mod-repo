# Terraria writing standard

## Terms

Use Resource Packs for vanilla replacements and TerrariaModder for code mods. Preserve identifiers such as UI.ResourcePacks and DirtBlock.

Use "static image" or "static images" for artwork without animation. Avoid "still image" and "still" as an art noun.
Use "frame" for one image in an animation. Keep literals such as `type=static` intact.
Keep "still" as an adverb when it means "even now".
Say "process the cached PNG offline" when reusing existing output. Say "generate a new static image" when requesting new artwork.

Name the view when you describe item art.
Use "inventory icon" for the image in an inventory slot.
Use "sprite displayed on the player when equipped" for equipment.
Use "sprite displayed in the world after placement" for tiles and furniture.
Avoid "worn art", "removable clothing as worn", "placed object" and "placed objects".

## Instructions

Write short English sentences. Use directory for a path. Avoid semicolons, vague lists and marketing claims.
Keep game text and paths intact. Respond in the player's language.
Describe each tool's inputs, effects and limits. Report PASS, WARN, FAIL or PARTIAL with evidence. Give NEXT for blocked work.
Keep workflows in skills and checks in the shared libraries. Separate build, installation, server observations and client effects.
