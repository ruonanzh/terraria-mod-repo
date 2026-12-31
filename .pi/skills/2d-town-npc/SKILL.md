---
name: 2d-town-npc
description: Replace town NPC and town pet sprites, heads and variants.
---

# Town NPCs and town pets

Follow [2D art](../2d-art/SKILL.md) for approval and packaging.
Use [asset links](../../../docs/game-data/asset-links.tsv) to find bodies, heads and portraits.
Check `TownNPCProfiles.cs` if the variant is unclear.

Example: find the Guide's textures.

`find_game_asset`

```json
{"action":"search","query":"Guide"}
```

The Guide has normal and Shimmer bodies. Each has 26 frames in a 40 × 1456 PNG.
The head IDs are 1 and 72. The Guide has no separate party body.
The Merchant and Nurse each have party textures for both forms.

For a color change, [recolor](../2d-static/SKILL.md#recolor-offline) the requested variants.
To change only clothing, mask the clothing pixels.

Apply the change to each requested frame and variant.
For a repeating mask, use [frame-relative coordinates](../2d-sheet/SKILL.md#edit-part-of-a-sprite-sheet).

Example: the Guide has a vertical frame stride of 56 pixels.

```python
frame_y = y % 56
```

For the Siamese cat, keep all 28 cells of 44 × 40 pixels. Leave the other five cat variants unchanged.

Use the [Guide preview](../2d-sheet/SKILL.md#preview-an-animation) to compare the requested action.
The Guide stands in frame 0, uses frame 1 in the air and walks in frames 2 through 15.
Keep frames 16 through 25 intact when you edit only the walk.
For a change to the sprite shape, use [local drawing](../2d-drawing/SKILL.md) on the requested frames.
