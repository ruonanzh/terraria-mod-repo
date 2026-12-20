---
name: mod-creator
description: "Use to investigate Terraria mechanics, design a resource pack, write C# gameplay mods or revise a bound project."
---

# Make a mod

## Start with the request

Before changing persistent data, explain backup and recovery limits. Use disposable saves only.

Use existing game art to test gameplay by default. Create new art only when the player explicitly requests it. Keep game assets out of distributed examples.
For texture specifications, recoloring, new artwork or frame checks, follow [Terraria pixel art](../2d-art/SKILL.md).
For new or changed items, follow [Item art](../2d-item/SKILL.md) even when you reuse game art.

1. Read [the documentation index](../../../docs/INDEX.md) and open the entry matching the request. Prefer game code, original resources, and current behavior when they differ from the guide.
2. For a research-only question, use the lookup steps below. Answer in the player's language and stop without creating a project. For a reported failure, distinguish the documented case from the player's run. State which cause remains unconfirmed and what evidence would distinguish it.
3. For a request to make or change a mod, identify the target, the change, and the result the player can observe. Follow `setup-workspace` first. Use `pack` for a vanilla resource pack or `modder` for a code mod. If setup is blocked, explain what is missing and stop. Once setup passes, use the closest reference and the lookup steps below to resolve facts that affect the proposal.
4. Reuse the bound project. If no project is bound, call `create_mod_folder` once. Wait for the call to succeed. For a new design or a change to agreed behavior, values or wording, follow `mod-page`. Write that proposal under `.preview/`.

   If a bug prevents the confirmed design from working, proceed directly to implementation in the bound project. Validate the fix. Test the fix. Skip the maintainer directory `scripts/` during mod sessions.
5. Show the proposal. End the turn. Before confirmation, the proposal page is the only authored deliverable. For art proposals only, make disposable proposal images locally under the bound project's `.preview/`. Use extracted originals and offline tools for those images.

   Until confirmation, prohibit paid generation, implementation, writes to `pack/` or `modder/`, and installation. If the player changes the request, update the same page. Wait for confirmation of the revised design. Ask about the design alone. Never include installation in that question. Never write another project.

## Look up an open question

Compare the requested behavior with one case that must stay unchanged.

1. Use the recorded installation. If its path is missing, follow `setup-workspace`.
2. For textures use `find_game_asset`. For translations follow [localization](../localization/SKILL.md).
3. Use `inspect_game_api` with `source=vanilla` for the installed game or `source=modder` for Core. Verify the version.
4. If ownership or behavior remains unclear, use `inspect_game_code` to find callers and read the relevant method. Record the build and relevant paths.

For example, investigate how Terraria checks a replacement texture.

| Question | Tool and arguments |
|---|---|
| Where is the original texture? | `find_game_asset` with `{"action":"search","query":"Images/Inventory_Back"}` |
| How does the game check its size? | `inspect_game_api` with `{"source":"vanilla","action":"decompile","target":"Terraria.GameContent.VanillaContentValidator"}` |
| Which code assigns the validator? | `inspect_game_code` with `{"source":"vanilla","action":"search","target":"VanillaContentValidator"}` |
| Which previews belong together? | Use `find_game_asset` with `action=preview` and the returned IDs. |
| Which file should the pack use? | Check the source, path, dimensions and case before extraction. |

Distinguish vanilla results from Workshop results. A preview can be enlarged. Use the original dimensions for the replacement. Check the exact `tableKey` and `caseMismatch` before claiming the game enforces a size. A matching filename alone cannot establish a table entry.

## Implement the confirmed proposal

1. Adapt the closest example from `reference/example_mod/`. For a resource pack, use `resource_pack` and write `pack/pack.json` and changed files under `pack/Content/`. For a code mod, follow [TerrariaModder](../terraria-modder/SKILL.md) and [runtime notes](../../../docs/modder.md). For a new item or weapon, follow [Item](../item/SKILL.md). For crafting, follow [Recipe](../recipe/SKILL.md). Adapt `mint_ping` for overlays.
2. Implement in the bound mod directory. Copy shared arrays or nested resources before changing them for one owner. For persisted changes, trace the save and load paths. Preserve existing save IDs when extending a mod. Keep the internal name stable when changing the display name.
3. Run `validate_mod` on the mod directory. Fix reported issues and repeat until it passes. A skipped build is incomplete.

## Test before delivery

For vanilla packs, verify the affected client. Never start TerrariaModder to test a vanilla pack. Check the active language or asset, an unaffected case and restoration after disabling the pack.

1. For trusted code, use `run_mod` in an isolated world. Verify the target ID, version and Loaded state for this run.
2. Check the requested change, an unaffected case and a fresh run with the mod disabled.
3. If the probe fails, check the current log and fix the cause. Run `validate_mod` again. Repeat the failed probe.
4. Report build, loading and observed behavior separately. Name unverified effects. Keep evidence under `.preview/`.

Trace each final texture for a new or changed item to the packaged file or the vanilla key in C#.
Follow [2d-art](../2d-art/SKILL.md) for the matching checks and [how-to-speak](../how-to-speak/SKILL.md) for the final reply.

## Install when requested

After validation and testing, report the result. Leave the game copy unchanged unless the player explicitly requested installation or an update for this version. If they did, follow `mod-installer` without asking again. Report isolated test results separately from observations in the player's installation.

For sharing, follow [mod-sharing](../mod-sharing/SKILL.md).
