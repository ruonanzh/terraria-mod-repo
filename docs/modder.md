# TerrariaModder on Apple Silicon

The first target is offline single-player Terraria 1.4.6.2, Steam build 27049944.
The [fork](https://github.com/ruonanzh/terraria-modder/tree/a7b34ca72b20c57346a808feea00bad475948dbf) supplies the compiler, Core and Mac host.
A Core version alone cannot identify this build. Windows client verification is pending.

Use .NET SDK 8 or later to build the fork against the installed game's assemblies.
If no compatible SDK is available, install the .NET 10 LTS SDK.

## MintPing

The [manifest](../reference/example_mod/mint_ping/modder/manifest.json) identifies
`mint-ping` version `1.1.0`. The [entry point](../reference/example_mod/mint_ping/modder/MintPing.cs)
subscribes to the overlay once. World entry resets the last count.
The counter sums Dirt Block stacks in the local player's inventory.
Opening the inventory hides the counter. World exit stops drawing.
Unload removes the subscription. The sample registers no items and writes no save data.

## Runs and saves

Code mods execute with the player's access. Use trusted code.
For everyday play, open `~/Applications/TerrariaModder.app`. Press F6 at the title
screen or in a world. Select the mods to load next time. Save, quit and reopen
the app. New mods start disabled. An update with the same ID keeps its selection.
Removing a mod clears its selection and keeps the saves. Steam still starts vanilla.

Player files live under `~/.gamer-agent-pi/terraria-modder/player/`. The next
selection is in `.mintlab/enabled-mods.client.json`. Back up the entire player
directory with the game closed. If the game moves or changes, locate it again
and run `install_runtime` with target `modder` to repair the app.

For a test, `run_mod` assembles a fresh copy under
`~/.gamer-agent-pi/terraria-modder/runs/<runId>/`.
The selected projects determine the full enabled list. An empty selection starts Core alone.
The launcher runs a temporary game copy. Steam's normal launch does not use this selection.

Each test has fresh saves under `runs/<runId>/data/`. Close the client and pass
the original test ID as `reuseRunId` to continue that test with its saves.

The old shared lab at `~/.gamer-agent-pi/terraria-modder/data/` stays intact.
Before the first player launch, close Terraria and back up the entire old lab,
including hidden files. To copy the old characters, worlds and their mod data,
explicitly request `install_runtime` with target `modder` and `copyLegacySaves=true`.
The player directory must be empty. The copy excludes old test selections and logs.

## Evidence

The run directory contains `run.json`, `launcher.log`, `build/logs/host.*` and
`build/logs/terrariamodder.log`. A process ID proves only that the launcher started.
The host records each manifest ID, version and state after content loading.
The Core log supplies the name, version and load summary for the same run.
An empty run must report zero loaded mods. It cannot confirm MintPing.

For a visual test, change the dirt count from 7 to 11 and compare the overlay with
the HUD log entries. Open the inventory, leave the world and reenter it.
Check for one counter. Restart with no selection, then with MintPing again.
Repeat once. Compare ordinary inventory items across restarts.

## Crafting checks

[Mint Blade](../reference/example_mod/mint_blade/modder/MintBlade.cs) registers
`mint-blade:blade` before queuing its recipe. The blade has base damage 17,
knockback 4 and a stack limit of one. Compare the inventory icon, dropped item
and held sword with the [32×32 texture](../reference/example_mod/mint_blade/modder/assets/MintBlade.png).
Check a swing, a hit and knockback separately. A successful load says nothing about combat.

[Clay Recipe](../reference/example_mod/clay_recipe/modder/ClayRecipe.cs) registers
only a recipe. In build 27049944, Terraria.ID.ItemID identifies DirtBlock as 2
and ClayBlock as 133. Both examples use seven Dirt Blocks and no station.

Start with Core alone to record the baseline. Run Clay Recipe alone, then both
examples together. Compare the RecipeRegistrar added and queued counts in each run.
A custom item can change which patches Core applies. A combined run cannot
establish that a recipe works alone. Check consumption for each recipe separately.

| Starting dirt | Crafts to attempt | Expected result |
|---|---|---|
| 6 | One | Unavailable, all six remain |
| 7 | One | One result, no dirt |
| 8 | One | One result, one dirt |
| 14 | Two | Two results, no dirt |

Count the cursor and inventory together. Move the first sword into a free slot
before crafting the second. Restart without the recipe and compare with baseline.

## Save checks

Use disposable copies of the whole lab. Keep one sword in the inventory and
one in a chest in world A. Record favorites, slots and vanilla items. Save,
close the client and restart. Compare totals before testing recovery.

Use separate copies for a disabled blade, Core alone and a vanilla client
without Core. An empty mod selection covers only Core alone. Keep personal
saves out of every run. After each save, enable the blade again and check both
items. Occupy the old slots in a separate trial and check for overwrites.

Keep a second item mod enabled for the world switch test. Visit A, B and A
in one process. Wait for each save. Check that B never inherits A's chest items.
With all 40 chest slots occupied, check for one pending item in A and none in B
after restart. Try claiming twice and count the gain. Repeat with a full inventory.

Test a display name change separately from a changed key, a removed definition
or a lower stack limit. Use a stackable item for the last case. Record any
untested migration or interrupted save as unverified.

### Tested boundaries on macOS

On game build 27049944, fork revision `4717e96` loaded Clay Recipe but added zero recipes when no mod registered an item.
Revision `dafc8a6` added one clay recipe in that case. It rejects unknown station names. The workbench field name is `WorkBenches`.

Changing the display name preserved both swords and the inventory favorite flag.
Changing the item key left the old items invisible. Keep the manifest ID and local key stable.

**Split oversized stacks before lowering a limit.** Back up the lab first.
In a separate test version, reducing the limit from 20 to 5 left stacks of 13 in both the inventory and chest.
The loader did not split them. This test did not establish safety for subsequent transfers or crafting.

## Sharing

Use [mod-sharing](../.pi/skills/mod-sharing/SKILL.md) for a local code mod ZIP.
Send the SHA-256 separately when authorized. The recipient needs their own
game and the exact fork in README.txt. The ZIP supplies neither.

Test on a clean Apple Silicon Mac without the author project, cache or Agent.
Read README.txt before installing anything. Confirm that it identifies the
required game build and fork. Follow its setup in a fresh directory.
Compare Core alone with the extracted mod. Check the current Core log and
repeat the relevant in-game check above. Close the game before moving files.
Disable, enable and disable again. Uninstall only the moved mod.
Restart after removal and check that the effect is gone and lab saves remain.
Record the platform and build with the results. Windows needs separate verification.
