---
name: 2d-town-npc
description: Create town NPC variants, heads and walk cycles.
---

# Create town NPC variants, heads and walk cycles

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, review and integration.
For a single pose, see [static images](../2d-static/SKILL.md).
For cell mapping and previews, see [sprite sheets](../2d-sheet/SKILL.md).

Read TownNPCProfiles.cs, Main.cs and NPC.cs. Confirm the body, head and variant keys together.
For the Siamese cat, check for 28 cells of 44 by 40 pixels before editing the sheet. Check that the other five variants remain unchanged.
The Guide's normal and shimmer bodies both measure 40 by 1456. Verify head IDs 1 and 72 separately.
Check a new resident's own registration. ExamplePerson registers 25 frames despite borrowing Guide animation.

## Pose page

Obtain the player's approval for one representative pose before drawing the page. Use the original pose as reference and the approved design as playerRef.
Describe alternating steps and opposite arm swings. Keep one scale, facing and baseline across cells. Preserve natural foot lifts.
For the Guide, keep standing 0 and airborne 1 separate. Walk uses 2 through 15.
Check interactions at 16 through 20 and directional hands and accessories at 21 through 25 against actual reachable states.

## Optional Seedance comparison

Use only an approved native frame checked against a single-frame original. Remove any magenta key conflict before sending.
The tool adds the fixed side camera, in-place loop, background and identity constraints.

Use `generate_2d_asset` with the approved first frame. Replace the example paths and prompt.

```json
{"action":"generate","type":"video","reference":"your_mods/walk/.preview/first.png","prompt":"Walk in place with alternating heel strikes.","out":"your_mods/walk/.preview/walk_v1.mp4"}
```

Save the task ID. For pending jobs, resume with the same ID and destination. Never resubmit an uncertain request.

```json
{"action":"resume","type":"video","taskId":"<task_id>","out":"your_mods/walk/.preview/walk_v1.mp4"}
```

Use `finish` with the saved task and zero-based frame indices to extract frames offline.

```json
{"action":"finish","type":"video","taskId":"<task_id>","frames":[21,23,25]}
```

Check actual resolution, crop, cycle length, duplicate poses and drift. Keep the original video, selection record and frame paths.
Compare each silhouette with the preceding selection. The first comparison wraps to the last selected pose.
A changing PNG hash can reflect color noise alone. For NO_SILHOUETTE_MOTION, try a different interval in the saved clip. Repair the walk locally if the outline stays fixed.
For CHROMA_FRINGE, compare the original frame and any separate cleanup candidate against the approved colors. Keep intentional violet.
Inspect the motion report for foot height, center drift and source indices. Review the true first and final frames separately from the selection.
Reselect locally to fill the walk sequence. Map the returned paths to the walking cells only.
Shift the loop start or repair a drifting head locally while retaining vertical movement.
Compare both routes for foot sliding, arm continuity, first-to-last transition, cost and repairs. For an approved client test, check turning, movement and restoration.
