---
name: 2d-npc
description: Replace sprites for enemies, critters and bosses.
---

# Enemy, critter and boss sprites

Follow [2D art](../2d-art/SKILL.md) for approval and packaging.
Start with [NPCs](../../../docs/game-data/npcs.tsv) and the original PNG.
For a boss, check which parts, heads and phases use separate textures.
Check `NPC.cs` or `Main.cs` if the game selects frames or applies a tint you cannot explain.

For a color change, [recolor](../2d-static/SKILL.md#recolor-offline) the original sheet.
Keep shared poses and gaps in their original positions.
For new poses, follow [sprite sheets](../2d-sheet/SKILL.md).

Example: compare both poses of `Images/NPC_1`. The 32 × 52 PNG has two 26-pixel cells.

`preview_2d_asset`

```json
{"type":"animation","source":"your_mods/slime/.preview/slime_v1.png","key":"Images/NPC_1"}
```

Check the resting and compressed shapes. The game can tint the same sheet for different slimes.
