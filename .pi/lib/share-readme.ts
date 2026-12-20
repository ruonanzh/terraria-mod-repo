export function shareReadme({ name, version, build, commit }: {
  name: string;
  version: string;
  build: string;
  commit: string;
}) {
  return `${name} ${version}
macOS on Apple Silicon, offline single-player, Terraria Steam build ${build}
Use only trusted mods. DLLs run with your account permissions.
Verify the ZIP SHA-256 with the sender before extracting it.
Use test characters and worlds only. Never use personal saves.
Separate saves cannot restrict what code can access.

Requirements
Use your own game and this TerrariaModder Core and launcher
https://github.com/ruonanzh/terraria-modder/tree/${commit}
No Agent or other mods are required. See manifest.json for optional dependencies.

Setup
Open Terminal in the fork directory. Replace the example game path.
APP="/path/to/Terraria.app"
LAB=$(mktemp -d "$HOME/TerrariaLab.XXXXXXXX")

echo "$LAB"
Save this path. In a new Terminal, set LAB to that path to reuse your saves.

If the matching Core and launcher are ready, skip the build.
Otherwise unpack the fork in a fresh directory and use .NET SDK 8 or later.
If no compatible SDK is available, install the .NET 10 LTS SDK.
The build downloads Lib.Harmony 2.4.2 and replaces all of build/mac.
bash build-mac.sh --app "$APP"

Install and test
Extract the ZIP separately. Copy the whole ${name} directory into
build/mac/TerrariaModder/mods/ (create mods if missing). Never merge or overwrite.
Check for build/mac/TerrariaModder/mods/${name}/manifest.json
Check enabled-mods.client.json or enabled-mods.json in build/mac/TerrariaModder/core
and "$LAB/.mintlab". If a list exists, verify it includes ${name}.
Never overwrite a list. Use a fresh fork and lab if necessary.
Launch from the fork directory with the same LAB for each test.
bash run-mac.sh --app "$APP" --data "$LAB"
Check the latest Core log in "$LAB/.mintlab/logs".
Find "Loaded:" with the name from manifest.json and v${version}.
Check the effect described in manifest.json in the game.

Disable and uninstall
Close the game and back up the entire lab including hidden files.
Custom items may disappear when a mod is absent. Removal cannot undo save changes.
Disable by moving ${name} outside mods. Launch again and check the effect is gone.
Uninstall by deleting only the moved directory. Keep the lab and other mods.
`;
}
