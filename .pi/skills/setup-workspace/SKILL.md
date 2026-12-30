---
name: setup-workspace
description: 'Use before creating or revising a Terraria mod, after a path or machine change, or when the player asks whether the workspace is ready.'
---

# Get the workspace ready

Check only the prerequisites for the current task.
You can read the workspace tables, inspect a local PNG or edit a project world offline.

## World projects

Reading, editing and validating a project world work offline.
For generation or texture previews, check the game paths in steps 1 to 3.
World generation uses the Terraria server included with the game.
These world tasks do not require a runtime check.

For world installation into Terraria, check the game paths in steps 1 to 3.
For installation into TerrariaModder, follow all setup steps with `target=modder`.

## 1. Required input

Reuse a recorded path when available. If the location is unknown, try automatic discovery before asking the player for a directory.

| Item | Default |
|---|---|
| Game directory | Run `try_set_game_dir` with no arguments. It scans the Steam libraries. |
| Runtime | Use `pack` for texture tools, `modder` for code mods or installation into TerrariaModder, and `code` for inspection. |

A Resource Pack with only text, music, sound effects or fonts
does not require a separate runtime check.
The tools check their dependencies when needed.

## 2. Steps

For world projects, use only the steps specified above.

Run the required checks in order, including in `codemode`.
Wait for each result before the next check.

Reuse successful checks for the same workspace and target in this session.
Repeat only the affected checks if a path, build or prerequisite changes.
A search with no matches does not require a new setup.

1. If a path is already recorded, go to step 2. Otherwise, run `try_set_game_dir`. If discovery fails, ask for the missing directory and record it with `set_game_dir`. Set only `gameDir` for Terraria.
2. Once the path is recorded or confirmed, run `check_game_paths` without arguments. Check the reported paths and any fallback warnings.
3. If the path check fails, stop. For a missing or stale path, repeat discovery and then run `check_game_paths` again. If discovery cannot find the installation, ask for the missing path. Do not continue until the check returns PASS.
4. If the task requires a runtime check, run `check_runtime` for the selected target. Follow the returned instructions.

Pi Desktop and this workspace provide the required tools.
No system .NET SDK is required.

Use `install_runtime` to prepare or repair TerrariaModder.
Report the app path.
If old progress exists, offer to copy it. Use `copyLegacySaves=true` only with explicit approval and with the game closed.

Keep the runtime separate from the original game. A missing Workshop directory does not establish subscription status or prevent local work.

Example: check the tools for a texture replacement.

`check_runtime`

```json
{"target":"pack"}
```

Example: prepare TerrariaModder for a code mod.

`install_runtime`

```json
{"target":"modder"}
```

## 3. Acceptance

Apply only the checks required for this task.

- The game directory and derived mod install directory are recorded.
- `check_game_paths` returns PASS for the recorded paths.
- `check_runtime` returns PASS for the selected target. Only a successful build verifies compilation.

## 4. Common errors

| Symptom | Action |
|---|---|
| Discovery finds no game | Ask the player for the install directory. Record it with `set_game_dir`. |
| A required component is unavailable | Follow the instructions from `check_runtime`. |
| The selected location differs from the supplied path | Check the fallback warning and confirm the intended installation before deploying. |

The workspace panel can miss installations in other directories.
Check the selected client and the actual path returned by `install_mod`.
