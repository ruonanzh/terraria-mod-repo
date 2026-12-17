---
name: mod-creator
description: "Use to investigate Terraria mechanics, design a resource pack, write C# gameplay mods or revise a bound project."
---

# Make a mod

## Start with the request

Before proposing a lower stack limit, read the [save precautions](../../../docs/tml.md#lowering-a-stack-limit).
Warn the player about first-load loss and include backups and advance splitting in the proposal.

Use existing game art to test gameplay by default. Create new art only when the player explicitly requests it. Keep game assets out of distributed examples.
For texture specifications, recoloring, new artwork or frame checks, follow [Terraria pixel art](../2d-art/SKILL.md).
For new or changed items, follow [Item art](../2d-item/SKILL.md) even when you reuse game art.

1. Read [the documentation index](../../../docs/INDEX.md) and open the entry matching the request. Prefer game code, original resources, and current behavior when they differ from the guide.
2. For a research-only question, use the lookup steps below. Answer in the player's language and stop without creating a project. For a reported failure, distinguish the documented case from the player's run. State which cause remains unconfirmed and what evidence would distinguish it.
3. For a request to make or change a mod, identify the target, the change, and the result the player can observe. Follow `setup-workspace` first. Use `pack` for a vanilla resource pack or `tml` for a gameplay mod. If setup is blocked, explain what is missing and stop. Once setup passes, use the closest reference and the lookup steps below to resolve facts that affect the proposal.
4. Reuse the bound project. If no project is bound, call `create_mod_folder` once. Wait for the call to succeed. For a new design or a change to agreed behavior, values or wording, follow `mod-page`. Write that proposal under `.preview/`.

   If a bug prevents the confirmed design from working, proceed directly to implementation in the bound project. Validate the fix. Test the fix. Skip the maintainer directory `scripts/` during mod sessions.
5. Show the proposal. End the turn. Before confirmation, the proposal page is the only authored deliverable. For art proposals only, make disposable proposal images locally under the bound project's `.preview/`. Use extracted originals and offline tools for those images.

   Until confirmation, prohibit paid generation, implementation, writes to `pack/` or `src/`, and installation. If the player changes the request, update the same page. Wait for confirmation of the revised design. Ask about the design alone. Never include installation in that question. Never write another project.

## Look up an open question

For gameplay, use the [inventory and Void Bag example](../../../docs/tml.md) to trace a candidate hook from its XML entry to each caller. Compare the requested case with a case that should stay unchanged.
For a Void Bag question, distinguish closing the storage window from toggling the item. Verify both item IDs and the stored item's eligibility.

1. Use the recorded installation. If its path is missing, follow `setup-workspace`.
2. Use the [documentation index](../../../docs/INDEX.md) to choose a table or wiki entry.
   - For IDs, stats and recipes, search the [game tables](../../../docs/game-data/INDEX.md) by name, key or ID. Read the header and matching rows.
   - For example, search `recipes.tsv` for `SwiftnessPotion`. Check the output column to distinguish recipes that produce it from recipes that use it.
   - For hooks, examples and in-game checks, read the matching row in the [tModLoader task map](../../../reference/tmodloader-wiki/INDEX.md).
   - For textures, use `find_game_asset`. For mod-created content, read the bound source.
   - If the build differs or the tables leave a question open, check the installed game with the tools below.
3. For a known type, use `inspect_game_api` with `source=vanilla` for Terraria or `source=tml` for tModLoader. Check the relevant build and method.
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

1. Adapt the closest example from `reference/example_mod/`. For a resource pack, use `resource_pack` and write `pack/pack.json` and changed files under `pack/Content/`. For a gameplay mod, use `clay_recipe` and write `build.txt` and real C# under `src/<InternalName>/`.
2. Implement in the bound mod directory. Copy shared arrays or nested resources before changing them for one owner. For persisted changes, trace the save and load paths. Preserve existing save IDs when extending a mod. Keep the internal name stable when changing the display name.
3. Run `validate_mod` on the mod directory. Fix reported issues and repeat until it passes. A skipped build is incomplete.

## Test before delivery

For vanilla packs, verify the affected client. Never start tModLoader to test a vanilla pack. Check the active language or asset, an unaffected case and restoration after disabling the pack.

1. For tModLoader, immediately after validation follow the [runner instructions](../../../tools/headless-test/README.md). Keep all probes and test data outside the delivery tree.
2. Exercise the game action the player would use. Check loading, the changed behavior, and an unaffected case.
3. Run the appropriate command from the workspace root. Replace the example path with the bound directory. For dirt to clay, use the approved quantity. For world data, use the second command.

```sh
node tools/headless-test/run.ts your_mods/clay_recipe recipe 7
node tools/headless-test/run.ts your_mods/clay_recipe world
```

4. For other recipes, write expected records to `.preview/recipes.json` and use `recipes` instead of `recipe 7`. Match the current package hash. Update the expectation after a quantity change. For persistence, verify the specific saved effect in a fresh process. The world probe checks only its own checkpoint.
5. If the probe fails, read the probe log. Fix the cause of the failure. Run `validate_mod` again. Repeat the failed probe. Check [documented discrepancies](../../../docs/traps.md) when the symptom matches.
6. Report observed values and log paths. Identify checks that remain pending, including headless gameplay on unsupported platforms and visible input or layout. Recipe registration alone cannot prove ingredient consumption. Separate build, server and client evidence. Update the result page in a writable bound project.

Trace each final texture for a new or changed item to the packaged file or the vanilla key in C#.
Follow [2d-art](../2d-art/SKILL.md) for the matching checks and [how-to-speak](../how-to-speak/SKILL.md) for the final reply.

## Install when requested

After validation and testing, report the result. Leave the game copy unchanged unless the player explicitly requested installation or an update for this version. If they did, follow `mod-installer` without asking again. Report isolated test results separately from observations in the player's installation.
