---
name: setup-workspace
description: 'Use before creating or revising a Terraria mod, after a path or machine change, or when the player asks whether the workspace is ready.'
---

# Get the workspace ready

**Goal**. Record the game path and check the prerequisites for installing mods.

## 1. Required input

Reuse a recorded path when available. If the location is unknown, try automatic discovery before asking the player for a directory.

| Item | Default |
|---|---|
| Game directory | Run `try_set_game_dir` with no arguments. It scans the Steam libraries. |
| Runtime | Run `check_runtime` after `check_game_paths` returns PASS. Choose `pack` for vanilla, `modder` for code mods or `code` for inspection. |

## 2. Steps

Run each step separately. Wait for its result before starting the next step. This also applies inside `codemode`. Never run discovery, path checks, and runtime checks in parallel. Wait for setup to pass before looking up game data or calling `create_mod_folder`.

Reuse successful checks only for the same workspace and target in the current session. Reuse requires unchanged paths, game build and prerequisites. Repeat the affected checks after a change or a failed lookup.

1. If a path is already recorded, go to step 2. Otherwise, run `try_set_game_dir`. If discovery fails, ask for the missing directory and record it with `set_game_dir`. Set only `gameDir` for Terraria.
2. Once the path is recorded or confirmed, run `check_game_paths` without arguments. Check the reported paths and any fallback warnings.
3. If the path check fails, stop. For a missing or stale path, repeat discovery and then run `check_game_paths` again. If discovery cannot find the installation, ask for the missing path. Do not continue until the check returns PASS.
4. Only after `check_game_paths` returns PASS, run `check_runtime` with the selected target. For missing prerequisites, run `install_runtime` with the same target. Only prepare the pinned fork for a requested code mod. For target=modder, repair a missing player app with `install_runtime` even if Core is ready. Report the app path. If old progress exists, offer to copy it. Use copyLegacySaves=true only after explicit approval and with the game closed. Do not prepare the fork for packs. Recommend only components in the missing list. All targets support .NET SDK 8 or later. If the SDK is missing, recommend the .NET 10 LTS SDK. After the player finishes setup, run `check_runtime` again.

Keep the runtime separate from the original game. A missing Workshop directory does not establish subscription status or prevent local work.

## 3. Acceptance

- The game directory and derived mod install directory are recorded.
- `check_game_paths` returns PASS for the recorded paths.
- `check_runtime` returns PASS for the selected target. Only a successful build verifies compilation.

## 4. Common errors

| Symptom | Action |
|---|---|
| Discovery finds no game | Ask the player for the install directory. Record it with `set_game_dir`. |
| The runtime is incomplete | Run `install_runtime`. Check the result with `check_runtime`. |
| The selected location differs from the supplied path | Check the fallback warning and confirm the intended installation before deploying. |

The workspace panel can show Unknown because packs and mods use separate roots. Verify the actual installation with its receipt and the game.
