---
name: setup-workspace
description: "Use when installation paths are unknown, a game moved, or a build prerequisite is missing."
---

# Locate Terraria

Use check_game_paths for a read-only recheck. Use try_set_game_dir to discover both Steam applications.
Use set_game_dir with gameDir or tmlDir when the player supplies a directory. Read the recorded paths and any fallback warnings.
Check each Workshop separately. Missing subscriptions do not prevent local work.

Use check_runtime with target pack for existing content, tml for C# builds or code for inspection.
If needed, use install_runtime for guidance. Recheck after the player installs the missing component.
Only a successful build verifies compilation. Never install a loader into Terraria.
Keep the two installation roots separate. The workspace panel may show Unknown for either project.
