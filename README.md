# Terraria for pi-desktop

Build a world, a vanilla Resource Pack or a TerrariaModder code mod for the installed Steam game.
See [examples](docs/INDEX.md). A pack uses Terraria directly.
Use the [world tools](tools/world/README.md) to generate and edit maps.
Each [world installation](.pi/skills/mod-installer/SKILL.md#worlds) creates a new save in the selected client.
Code mods currently target the offline Apple Silicon client with separate saves.
Only run trusted code. A separate save directory does not restrict file access.

Run `node scripts/run-tests.mjs` with Node 24 and Bun.
Run `node ../pi-desktop/node_modules/typescript/bin/tsc -p scripts/tsconfig.json` with the adjacent product dependencies.
Pi Desktop supplies the .NET runtime and C# compiler.
The workspace includes the asset reader, API probe and TerrariaModder build tool.
Players do not need a system .NET SDK.
Maintainers need an SDK to rebuild the bundled tools.
Set TERRARIA_ASSET_LIVE=1 to check local assets on build 27049944.
Keep game files, caches and saves local.
