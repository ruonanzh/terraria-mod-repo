# Terraria for pi-desktop

Build a vanilla Resource Pack or a TerrariaModder code mod for the installed Steam game.
See [examples](docs/INDEX.md). A pack uses Terraria directly.
Code mods currently target the offline Apple Silicon client with separate saves.
Only run trusted code. A separate save directory does not restrict file access.
See [sharing](docs/modder.md#sharing) for independent installation and removal.

Run `node scripts/run-tests.mjs` with Node 24 and Bun.
Run `node ../pi-desktop/node_modules/typescript/bin/tsc -p scripts/tsconfig.json` with the adjacent product dependencies.
Inspection, asset tools and the Mac code compiler use .NET SDK 8 or later.
If no compatible SDK is available, install the .NET 10 LTS SDK.
On first use, the inspection and asset tools may need to download .NET 8 reference packs from NuGet.
Set TERRARIA_ASSET_LIVE=1 to check local assets on build 27049944.
Keep game files, caches and saves local.
