# Terraria for pi-desktop

Build a vanilla Resource Pack or a TerrariaModder code mod for the installed Steam game.
See [examples](docs/INDEX.md). A pack uses Terraria directly.
Code mods currently target the offline Apple Silicon client with separate saves.
Only run trusted code. A separate save directory does not restrict file access.
See [sharing](docs/modder.md#sharing) for independent installation and removal.

Run `node scripts/run-tests.mjs` with Node 24 and Bun.
Run `node ../pi-desktop/node_modules/typescript/bin/tsc -p scripts/tsconfig.json` with the adjacent product dependencies.
Inspection and asset helpers use .NET 8. Prepare the .NET 9 SDK for the Mac code compiler.
Set TERRARIA_ASSET_LIVE=1 to check local assets on build 27049944.
Keep game files, caches and saves local.
