---
name: 2d-town-npc
description: Create town NPC variants, heads and walk cycles.
---

# Create town NPC variants, heads and walk cycles

Follow [Terraria pixel art](../2d-art/SKILL.md) for approval, references, local processing, checks and recovery.
Use the bound project and replace example paths with the selected files.

Read TownNPCProfiles.cs, Main.cs and NPC.cs. Confirm the body, head and variant keys together.
For the Siamese cat use the cat template after verifying 28 cells of 44 by 40. Compare the other five variants unchanged.
The Guide's normal and shimmer bodies both measure 40 by 1456. Verify head IDs 1 and 72 separately.
Check a new resident's own registration. ExamplePerson registers 25 frames despite borrowing Guide animation.

## Pose page

Approve one representative pose before drawing the page. Use the original action as image 1 and the approved design as image 2 with pose enabled.
Describe alternating steps and opposite arm swings. Keep one scale, facing and baseline across cells. Preserve natural foot lifts.
For the Guide, keep standing 0 and airborne 1 separate. Walk uses 2 through 15.
Check interactions at 16 through 20 and directional hands and accessories at 21 through 25 against actual reachable states.

```json
{"action":"assemble","type":"town_npc","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/guide.png","name":"walk_repair","sheet":{"build":"1.4.6.2/27049944","template":"guide","mapping":[{"to":2,"source":"your_mods/Spring/.preview/walk_page.png","crop":[0,0,40,56]}]}}
```

Repeat the mapping for each changed pose. Compare the walk strip and 10 fps preview with the original. Verify speed in play.

## Optional Seedance comparison

Use only an approved native frame checked against a single-frame original. Remove any magenta key conflict before sending.
The tool adds the fixed side camera, in-place loop, background and identity constraints.
Add lastFrame only for an intentional endpoint comparison. Keep all other inputs fixed.

```json
{"action":"generate","type":"town_npc","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/step40x56.png","name":"walk_a","video":"submit","source":"your_mods/Spring/.preview/approved.png","prompt":"Walk with alternating heel strikes and clear opposite arm swings.","palette":"your_mods/Spring/.preview/colors.gpl"}
```

Save the task ID. Keep the original reference path on resume and process. Resume the same name after submission or a pending status. If submission is uncertain, check provider history and stop.

```json
{"action":"process","type":"town_npc","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/step40x56.png","name":"walk_a","video":"resume"}
```

Select 1 to 32 strictly increasing zero-based indices from the saved video. Exclude the final frame. The following three frames illustrate selection only.

```json
{"action":"process","type":"town_npc","modDir":"your_mods/Spring","reference":"your_mods/Spring/.preview/step40x56.png","name":"walk_a","video":"process","frames":[21,23,25]}
```

Check actual resolution, crop, cycle length, duplicate poses and drift. Keep the original video, selection record and frame paths.
Compare each silhouette with the preceding selection. The first comparison wraps to the last selected pose.
A changing PNG hash can reflect color noise alone. For NO_SILHOUETTE_MOTION, try a different interval in the saved clip. Repair the walk locally if the outline stays fixed.
For CHROMA_FRINGE, compare the original frame and any separate cleanup candidate against the approved colors. Keep intentional violet.
Inspect the motion report for foot height, center drift and source indices. Review the true first and final frames separately from the selection.
Reselect locally to fill the walk sequence. Map the returned paths to the walking cells only.
Shift the loop start or repair a drifting head locally while retaining vertical movement.
Compare both routes for foot sliding, arm continuity, first-to-last transition, cost and repairs. Recheck turning, movement and restoration in game.
