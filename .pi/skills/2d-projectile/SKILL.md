---
name: 2d-projectile
description: Create poses for pets that follow the player or check frames for rotating projectiles.
---

# Create following pet poses or check rotating projectile frames

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, review and integration.
For cell mapping and previews, see [sprite sheets](../2d-sheet/SKILL.md).

Trace Projectile.cs and Main.cs to confirm the drawing owner. For a town pet, use [town NPCs](../2d-town-npc/SKILL.md).
For Projectile_111, obtain the player's approval for poses 0, 4, 6 and 7 before drawing transitions.
Keep the same facing direction and pixel scale across the page.

For Projectile_111, verify the 48 by 320 sheet before editing. Use the original pose and approved design for new art.

Idle uses 0, running uses 0 through 6, rising uses 4, falling uses 6 and following uses 7.
Review shared poses after every repair. Correct reversed cells individually after checking game flips.
For rotation, trace the draw origin and offsets. Check the center across angles and both directions.
For an approved client test, check summoning, turns, jumps, catch-up and dismissal. Check the item and Buff images separately.
