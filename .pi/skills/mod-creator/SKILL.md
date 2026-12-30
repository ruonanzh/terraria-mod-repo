---
name: mod-creator
description: Investigate Terraria mechanics, plan or revise a world, a Resource Pack or a TerrariaModder code mod.
---

# Make a Terraria mod

Follow [workspace setup](../setup-workspace/SKILL.md) for the task.
Use [how to speak](../how-to-speak/SKILL.md) for every player reply.

## Start with the request

Use the [documentation index](../../../docs/INDEX.md) and the closest example.
For a question, answer from evidence without creating a project.

- To generate a world or compare seeds, follow [world generation](../world-generation/SKILL.md).
- To inspect or modify a selected world, follow [world editing](../world-edit/SKILL.md).
- Use a Resource Pack to replace [textures](../2d-art/SKILL.md),
  [text](../localization/SKILL.md), [music](../music/SKILL.md),
  [sound effects](../sound/SKILL.md) or [fonts](../font/SKILL.md).
  You can combine these changes in one pack.
- For new behavior, live UI, items or recipes, use [TerrariaModder](../terraria-modder/SKILL.md).

For a clear world request, skip unrelated mechanics and source searches.
A project can contain several worlds. It can also contain a Resource Pack or a code mod.
The validator accepts one package directory per project, either `pack/` or `modder/`.
Check each requested world and the package separately.

Use Terraria by default for worlds and Resource Packs.
Use TerrariaModder when the player requests it or the project requires a code mod.
Install a world and its companion Resource Pack into the same client.
An enabled Resource Pack affects all worlds in that client.

For texture keys, frame layouts and game IDs, use [game data](../../../docs/game-data/INDEX.md).
Use [Game Inspector](../game-inspector/SKILL.md) when the game behavior or API is unclear.
Select one source per query. Use `source=vanilla` for Terraria or `source=modder` for TerrariaModder Core.
These tools do not accept the `dll` parameter.
For Core, `inspect_game_code` supports `status` and `search`. Use `inspect_game_api` to decompile a method.
Check only what affects the design. Identify what should stay unchanged.
For a texture replacement, check the original key, case and dimensions. A preview can be enlarged.

For player images, follow [Use player images](../2d-art/SKILL.md#use-player-images).

## Agree on the design

Reuse the bound project. If none is bound, call `create_mod_folder` once before writing the proposal.
Use [Mod Page](../mod-page/SKILL.md) for a new design or a change to agreed behavior, values or wording.
Explain the launch method and any effect on saves. Explain backup and recovery limits before changing persistent data.
Before confirmation, you can create the proposal page and save copies of the player's original images.
Show existing images or player attachments. Describe new artwork in text.
Show the proposal and wait for confirmation. Revise the same page if the player requests changes.
Do not draw, recolor, generate worlds, edit terrain or write implementation files before confirmation.
Generating the approved world is part of production. Game tests require separate approval.
Ask about the design alone. Paid generation requires separate approval.

## Make the approved change

For a pack, adapt [the example](../../../reference/example_mod/resource_pack/pack/) under `pack/`.
Use `pack.json` and put changed resources under `pack/Content/`.
For a code mod, work under `modder/`. Keep save IDs stable.
For persistent changes, trace both the save and load paths.
Reuse existing artwork by default. For item textures, follow [item art](../2d-item/SKILL.md).
Keep game assets out of distributed examples. Keep scripts and previews in `.preview/`. Edit the selected world in `working/`.
For shared data, copy the part you change if other owners must keep their values.
Check the final texture binding in the pack or C# source.
Skip the maintainer directory `scripts/` during mod sessions.

Fix errors within the approved design without a new proposal.
If the requested result changes, update the proposal and ask for confirmation.

## Validate and deliver

Review the request and run `validate_mod`. Fix reported errors and validate the revised project.
For a world, supply its manifest. For a code mod, a skipped build is incomplete.

Only write or run a game test if the player explicitly requests or approves that kind of test.
Otherwise, continue to delivery without asking for test approval.
For an approved Resource Pack test, use the intended client.
Check the replacement with the pack enabled and disabled.
For an approved code mod client test, see [runtime notes](../../../docs/modder.md#runs-and-saves).
Use disposable saves. `run_mod` launches a graphical client. This workspace has no Headless runner.
For an approved client test, verify the requested change and one unaffected case. Check restoration if relevant.
If the player requests Headless testing, report that limit. Do not substitute a client launch.
For code mods, check the manifest ID, version and Loaded state for the same run. Keep test evidence in `.preview/`.

Report validation, loading and observed behavior separately. State what remains unverified.
Share the [finished Mod Page](../mod-page/SKILL.md#finished-mod-summary) and the relevant files.
For artwork, include the finished PNG and any returned Art Card. Use the actual paths.

## Install when requested

Follow [mod installation](../mod-installer/SKILL.md) only when the player requests installation or an update for this version.
Design and test approval do not authorize installation.
