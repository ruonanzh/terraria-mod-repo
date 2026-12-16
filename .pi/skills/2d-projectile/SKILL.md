---
name: 2d-projectile
description: Create following pet poses or check rotating projectile frames.
---

# Create following pet poses or check rotating projectile frames

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, references, local processing, checks and recovery.
Use the bound project and replace example paths with the selected files.

Trace Projectile.cs and Main.cs to confirm the drawing owner. For a town pet, use [town NPCs](../2d-town-npc/SKILL.md).
For Projectile_111, approve poses 0, 4, 6 and 7 before filling the transitions.
For generation, use pose with the corresponding original and approved design. Describe a single action such as a rabbit rising with tucked feet.
Keep the same facing direction and pixel scale across the page.

```json
{"action":"assemble","type":"projectile","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/Projectile_111.png","name":"rabbit","sheet":{"build":"1.4.6.2/27049944","template":"bunny","mapping":[{"to":4,"source":"your_mods/Spring/.preview/page.png","crop":[0,40,48,40]}]}}
```

This crop selects the fifth cell on a four-column page. Compare the 48 by 320 sheet with the original.
Idle uses 0, running uses 0 through 6, rising uses 4, falling uses 6 and following uses 7.
Review shared poses after every repair. Correct reversed cells individually after checking game flips.
For rotation, trace the draw origin and offsets. Check the center across angles and both directions.
Test summon, turn, jump, catch-up and dismissal. Check the item and Buff images separately.
