---
name: mod-installer
description: 'Install worlds, Resource Packs and code mods. Update installed packs and code mods.'
---

# Install a mod into the game

Install only when the player requests it. Use the bound project.

## Worlds

Use the selected world manifest. If several worlds match the request, ask which one to install.

Example: install a world into Terraria.

`install_mod`

```json
{"modDir":"your_mods/star_island","world":"your_mods/star_island/worlds/<world_id>/project.world.json"}
```

Example: install a world into TerrariaModder.

`install_mod`

```json
{"modDir":"your_mods/star_island","world":"your_mods/star_island/worlds/<world_id>/project.world.json","target":"modder"}
```

Each installation creates a new save. Existing worlds keep their progress.

Tell the player to select Single Player, choose a character and select the world by its returned name.

The player can delete unwanted worlds in the game.

The remaining sections cover Resource Packs and code mods.

## Resource Packs

Install the validated pack into the client the player uses.
Keep the project directory name when updating a pack.

Example: install or update a pack for Terraria.

`install_mod`

```json
{"modDir":"your_mods/mint_theme"}
```

Example: install a companion Resource Pack into TerrariaModder.

`install_mod`

```json
{"modDir":"your_mods/star_island","target":"modder"}
```

Install the [world](#worlds) and its companion pack into the same client.

If the player requests both clients, install the pack once for each client.

### Enable and order packs

- Terraria: open Workshop and select Use Resource Packs.
- TerrariaModder: open Resource Packs from the main menu.

Move the pack to the enabled list. Select Back to apply the changes.

When two packs replace the same resource, the pack higher in the enabled list has priority. Use the arrows to change the order.

For a language pack, check the active game language.

## Install or update a package

Follow `setup-workspace` if the paths changed. Run `validate_mod` if validation is missing or stale.
Use the same project and client for an update. Report the directory returned by `install_mod`.

Example: if `mint_theme` and `mint_theme_pimod` are taken, the tool installs the pack in `mint_theme_pimod1`. The next installation updates that directory.

## Start a code mod

For trusted code, close Terraria before installation. Tell the player to open `~/Applications/TerrariaModder.app` and press F6.
New mods start disabled. The player selects mods, saves the selection and restarts the app.
Updates keep the selection for the same ID.
Use `run_mod` with the installed source only for an approved client test. Leave unrelated packages unchanged.

## Check the result

For code mods, read the current launch log if available. Verify the manifest ID, version and Loaded state. A mod count alone cannot identify the installed project.

For a Resource Pack, ask the player to check the enabled pack and the affected menu or asset. Distinguish copying files, enabling the package and observing the change.

For an approved client test, verify the effect and one unchanged case. For MintPing, change the Dirt Block count and check the overlay.

For a language pack, compare the targeted label and one unchanged menu item.

Say whether each result came from visible play or a headless run. See [failure checks](../../../docs/traps.md) if the result differs.

Use `mod-page` for a finished-mod summary only when the session has a writable bound mod directory. Otherwise, summarize in text.
