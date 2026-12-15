---
name: mod-installer
description: "Use when a player requests installation, replacement, removal or instructions for trying a completed project."
---

# Install or remove

Read the bound project and its last validation. Follow setup-workspace if the paths changed.
For an installation request, call install_mod with modDir and action install.
If validation is missing or stale, run validate_mod again and check the result before retrying.
If another package owns the target, preserve it. Agree on a new identity and rebuild.
Report the actual location. Leave other enabled packages unchanged.

For vanilla, open Workshop and enable the pack in Resource Packs. Check the selected language.
For tModLoader, enable the mod in Manage Mods and reload.
Ask the player to check the requested effect and an unaffected case.

Before removal, have the player disable the package and close the game.
Call install_mod with action uninstall only for the requested project.
If the receipt or files disagree, preserve both and explain the conflict.
Reopen the game to check restoration. Do not delete player saves.
