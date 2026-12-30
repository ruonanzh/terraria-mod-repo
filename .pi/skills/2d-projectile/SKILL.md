---
name: 2d-projectile
description: Replace sprites for projectiles, pets, minions and sentries.
---

# Projectile sprites

Follow [2D art](../2d-art/SKILL.md) for approval and packaging.
Find the projectile in [projectiles.tsv](../../../docs/game-data/projectiles.tsv).
For a town pet, use [town NPCs](../2d-town-npc/SKILL.md).

For a pet or summon, distinguish the projectile from the item icon and Buff icon.
For a color change, [recolor](../2d-static/SKILL.md#recolor-offline) the original sheet.
For a rotating sprite, use an image preview. Check the draw origin if the sprite appears off-center.

Example: compare the Bunny pet's run and follow poses.

`preview_2d_asset`

```json
{"type":"animation","source":"your_mods/bunny/.preview/bunny_v1.png","key":"Images/Projectile_111","actions":{"Run":[0,1,2,3,4,5,6],"Follow":[7]}}
```

This 48 × 320 sheet also uses frame 0 at rest, 4 when rising and 6 when falling.
Check [frame selection](../2d-sheet/SKILL.md) if an action uses the wrong pose.
