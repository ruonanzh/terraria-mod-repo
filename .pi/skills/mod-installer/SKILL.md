---
name: mod-installer
description: 'Use when the player wants to install, update or remove a world preset, Resource Pack or code mod. Covers game files, restart, and gameplay checks.'
---

# Install a mod into the game

**Goal**. Install or uninstall the game copy requested by the player.

## World presets

Use the selected manifest. If the request is ambiguous, ask which world the player means.
Only install, update or remove a preset when the player requests it.
Close TerrariaModder before changes. For installation, follow [workspace setup](../setup-workspace/SKILL.md#world-projects).

Example: install or update a validated world preset.

`install_mod`

```json
{"modDir":"your_mods/<project>","world":"your_mods/<project>/worlds/<world_id>/project.world.json","action":"install"}
```

Tell the player to open TerrariaModder, choose Single Player and select a character.
On the world selection screen, open World Presets, choose Create World and confirm the name.
World presets need no F6 selection. TerrariaModder uses separate saves.

Example: remove a preset.

`install_mod`

```json
{"modDir":"your_mods/<project>","world":"your_mods/<project>/worlds/<world_id>/project.world.json","action":"uninstall"}
```

Each creation makes a new world. Updating or removing the preset leaves existing saves unchanged.
The remaining sections cover Resource Packs and code mods.

## 1. Install

Start this procedure only when the player asks to install the mod in their game. Use the bound project. Follow `setup-workspace` if the paths changed.

If validation is missing or stale, run `validate_mod` again. After it passes, run `install_mod` with `modDir=your_mods/<mod_directory_name>` and `action=install`.

Replace the placeholder with the actual directory name. Check the installed pack manifest or compiled package at the reported path. Report the actual location. If another package owns the target, preserve it. Agree on a new identity and rebuild.

## 2. Uninstall

Before removal, have the player disable the package and close the game. When the player requests removal, run `install_mod` with the same `modDir` and `action="uninstall"`. The workspace source stays available for reinstallation.

If the tool reports changed or unrecorded files, tell the player which copy needs review. If the receipt disagrees with the installed files, preserve both. Do not delete player saves or change unrelated packages.

## 3. Restart

For a Resource Pack, tell the player how to enable the pack in Workshop under Resource Packs. Explain the language and pack order.
For trusted code, close Terraria before installation. Tell the player to open `~/Applications/TerrariaModder.app` and press F6.
New mods start disabled. The player selects mods, saves the selection and restarts the app.
Updates keep the selection for the same ID. Removal clears that ID.
Use `run_mod` with the installed source only for an approved client test. Leave unrelated packages unchanged.

## 4. Check the log

For code mods, read the current launch log if available. Verify the manifest ID, version and Loaded state. A mod count alone cannot identify the installed project.

For a Resource Pack, ask the player to check the enabled pack and the affected menu or asset. Distinguish copying files, enabling the package and observing the change.

## 5. Check capability behavior

For an approved client test, verify the effect and one unchanged case. For MintPing, change the Dirt Block count and check the overlay.

After removal, ask the player to restart the game and check the original behavior. For a language pack, compare the targeted label and one unchanged menu item.

Say whether each result came from visible play or a headless run. See [failure checks](../../../docs/traps.md) if the result differs.

Use `mod-page` for a finished-mod summary only when the session has a writable bound mod directory. Otherwise, summarize in text.
