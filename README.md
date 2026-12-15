# Terraria for pi-desktop

Open this workspace to design a vanilla resource pack or write a C# mod for tModLoader.
Use the [examples](docs/INDEX.md) to compare the two layouts.
The workspace panel may show Unknown because the two package types use different installation roots.

Run `node scripts/run-tests.mjs` with Node 24 and Bun for offline checks.
Run `node ../pi-desktop/node_modules/typescript/bin/tsc -p scripts/tsconfig.json` with the adjacent product dependencies.
The inspection and asset helpers need a .NET 8 runtime and a compatible SDK. C# diagnostics also use the SDK.
For local integration tests set TERRARIA_ASSET_LIVE=1 and TML_DIAGNOSTIC_DIR to the loader directory.
Generate the twelve original cases with `node scripts/acceptance/validate-cases.mjs <loader> --generate <scratch>` after running the offline checks.
Set TML_DIAGNOSTIC_CASES to the resulting fixtures directory before rerunning the suite.

Game checks use isolated copies. Keep all game files, credentials, caches and saves local.
