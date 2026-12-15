---
name: mod-creator
description: "Use to investigate Terraria mechanics, design a resource pack, write C# gameplay mods or revise a bound project."
---

# Make a Terraria mod

Read [the index](../../../docs/INDEX.md) and open the closest example.
Prefer current game code, original files and measured behavior when the guide differs.
Use setup-workspace if the installation is unknown.
For a question, inspect the relevant method or asset, answer with the build and source, then stop without creating a project.

## Agree on the change

Use inspect_game_api for a known type and inspect_game_code for callers. Select vanilla for existing assets or tml for gameplay.
Use find_game_asset for original textures and Workshop comparisons. Check the source before extraction.
Describe the result the player can observe. Reuse the bound directory.
If unbound, call create_mod_folder before the first write.
Follow mod-page to write only a proposal under .preview/ and link it. Stop for explicit confirmation.
Process edits to the proposal before implementation. Never write another project.

## Implement the approved choice

For a resource pack, write pack/pack.json and changed files under pack/Content/.
For a gameplay mod, write build.txt and real C# code under src/<InternalName>/.
Keep the internal name stable when changing the display name. Keep probes outside the delivery tree.
Call validate_mod with the bound modDir. Fix failures and revalidate. A skipped build is incomplete.

## Test before delivery

After validation, immediately follow [the isolated runner](../../../tools/headless-test/README.md).
For a dirt-to-clay recipe, run the first command with the bound project and approved material count. For world state, run the second.

```sh
node tools/headless-test/run.ts your_mods/clay_recipe recipe 7
node tools/headless-test/run.ts your_mods/clay_recipe world
```

The runner builds a separate probe. For other recipes, write expected records to .preview/recipes.json as described in the runner guide.
Run the same command with recipes instead of recipe 7. Keep all test data outside the delivery tree.
Match the package hash and current assertions. Check loading, the change and a boundary or unaffected case.
On failure, inspect this run's logs, repair the cause, validate and rerun. Update the expectation after a quantity change.
For vanilla packs, graphics and sound, verify the affected client. Never start tModLoader to test a vanilla pack.
Report unavailable checks. Recipe registration alone cannot prove inventory consumption with a character.
Separate build, server and client evidence. Update the result page and follow mod-installer for requested installation.
