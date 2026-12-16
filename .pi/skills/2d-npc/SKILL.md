---
name: 2d-npc
description: Draw and repair enemy or critter poses across animation states.
---

# Draw and repair enemy or critter poses across animation states

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, references, local processing, checks and recovery.
Use the bound project and replace example paths with the selected files.

Check Main.cs and NPC.cs for the target build. List the actions sharing each pose.
For NPC_1, start with the resting shape and its most compressed pose. Review the silhouette and ground contact before drawing transitions.
Use the complete same-action frame as reference. Use the exact approved concept PNG as playerRef.

```json
{"action":"generate","type":"npc","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/rest32x26.png","pose":true,"name":"sprout","playerRef":"your_mods/Spring/.preview/design.png","palette":"your_mods/Spring/.preview/colors.gpl","prompt":"Draw a resting sprout slime facing left. Keep the leaf upright and the base planted."}
```

Process the approved raw frame locally. For a page, use one scale and pitch, then crop each corrected cell.

```json
{"action":"assemble","type":"npc","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/NPC_1.png","name":"rest","sheet":{"build":"1.4.6.2/27049944","template":"slime","mapping":[{"source":"your_mods/Spring/.preview/art-sprout_small/result.png","to":0}]}}
```

The sheet is 32 by 52. Check both 26-row cells in idle, moving and special states.
Watch the original grayscale texture under game tint. Compare facing, landing and acceleration.
Repair only the faulty cell and review every action that shares it. Preserve the first output for comparison.
For segmented creatures or phase changes, trace separate parts, heads and custom drawing before applying a template.
