---
name: 2d-player-skin
description: Replace shared base textures for player characters.
---

# Player skin textures

Follow [2D art](../2d-art/SKILL.md) for approval and packaging.
For clothing the player equips, use [equipment](../2d-equipment/SKILL.md).
Identify which characters share the requested part. Check `PlayerTextureID` and `PlayerDataInitializer` if the mapping is unclear.
For outerwear, check parts 6 and 13 for shared textures.
Explain any shared effect in the proposal.

Use a [mask](../2d-static/SKILL.md#recolor-offline) to change only the requested area.
Keep the shortened last cell of `Images/Player_0_0` in its 40 × 1118 PNG.

Example: compare the replacement part with the original.

`preview_2d_asset`

```json
{"type":"image","source":"your_mods/skin/.preview/skin_v1.png","compareKey":"Images/Player_0_0"}
```

Example: check the head texture on the character.

`preview_2d_asset`

```json
{"type":"wearable","source":"your_mods/skin/.preview/skin_v1.png","key":"Images/Player_0_0"}
```

The same skin color applies to both previews.

If another character changes unexpectedly, check which file both characters use.
