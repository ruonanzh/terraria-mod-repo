# TerrariaModder on Apple Silicon

The first target is offline single-player Terraria 1.4.6.2, Steam build 27049944.
The [fork](https://github.com/ruonanzh/terraria-modder/tree/4717e96138b435ae0f49074d83f49968fe3df529) supplies the compiler, Core and Mac host.
A Core version alone cannot identify this build. Windows client verification is pending.

## MintPing

The [manifest](../reference/example_mod/mint_ping/modder/manifest.json) identifies
`mint-ping` version `1.1.0`. The [entry point](../reference/example_mod/mint_ping/modder/MintPing.cs)
subscribes to the overlay once. World entry resets the last count.
The counter sums Dirt Block stacks in the local player's inventory.
Opening the inventory hides the counter. World exit stops drawing.
Unload removes the subscription. The sample registers no items and writes no save data.

## Runs and saves

Code mods execute with the player's access. Use trusted code.
Each launch assembles a fresh copy under
`~/.gamer-agent-pi/terraria-modder/runs/<runId>/`.
The selected projects determine the full enabled list. An empty selection starts Core alone.
The launcher runs a temporary game copy. Steam's normal launch does not use this selection.

The shared lab directory is `~/.gamer-agent-pi/terraria-modder/data/`.
A new lab starts empty. Its format marker is `.mintlab/version`.
Close the previous client before starting a new run. Removal of a mod leaves the lab intact.
Keep backups of the whole lab together, including hidden files, while the game is closed.

## Evidence

The run directory contains `run.json`, `launcher.log`, `logs/host.*` and
`logs/terrariamodder.log`. A process ID proves only that the launcher started.
The host records each manifest ID, version and state after content loading.
The Core log supplies the name, version and load summary for the same run.
An empty run must report zero loaded mods. It cannot confirm MintPing.

For a visual test, change the dirt count from 7 to 11 and compare the overlay with
the HUD log entries. Open the inventory, leave the world and reenter it.
Check for one counter. Restart with no selection, then with MintPing again.
Repeat once. Compare ordinary inventory items across restarts.
