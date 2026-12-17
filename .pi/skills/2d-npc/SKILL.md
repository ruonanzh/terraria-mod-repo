---
name: 2d-npc
description: Draw and repair enemy or critter poses across animation states.
---

# Draw and repair enemy or critter poses across animation states

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, review and integration.
For a single pose, see [static images](../2d-static/SKILL.md).
For cell mapping and previews, see [sprite sheets](../2d-sheet/SKILL.md).

Check Main.cs and NPC.cs for the draw calls. List the actions sharing each pose.
For NPC_1, start with the resting shape and its most compressed pose. Review the silhouette and ground contact before drawing transitions.
Use the complete same-action frame as reference. Use the exact approved concept PNG as playerRef.

Review the finished pose before assembly. For a page, use one scale and pitch, then crop each corrected cell.

The sheet is 32 by 52. Check both 26-row cells in idle, moving and special states.
Watch the original grayscale texture under game tint. Compare facing, landing and acceleration.
Repair only the faulty cell. Review every action that uses the repaired cell. Preserve the first output for comparison.
For segmented creatures or phase changes, trace separate parts, heads and custom drawing.
