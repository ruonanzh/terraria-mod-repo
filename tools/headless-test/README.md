# Test tModLoader mods without a window

Run these commands from the repository root with Node.js 24 and the .NET 8 runtime. First run `validate_mod` on the project. Use the same tModLoader installation for both steps. Run only trusted code. Separate save and loader directories isolate test data, but a mod can still access local files.

```sh
node tools/headless-test/run.ts your_mods/clay_recipe recipe 7
node tools/headless-test/run.ts your_mods/clay_recipe world
```

The first command loads a baseline, then loads the project with LabObserver. It checks the recipe owner, uniqueness, ingredients, quantities, recipe groups, crafting stations and conditions. The example requires seven Dirt Blocks for one Clay Block. If you change the cost to eight, validate again and replace `7` with `8`. The example assumes no external dependencies.

The second command creates a small world with LabTick. It checks the update counter before, during and after a simulated connection. No player character joins. After saving and exiting, the runner copies the world and mod data into a new directory. A fresh process reads the checkpoint to verify that the probe saved its own data.

The runner prints the temporary directory for each run. Check `status.json` for launch arguments, process IDs and exit status. Check `packages.json` for loaded packages and hashes. Read the observations in `save/observed.json` or `save/result*.json`. The runner preserves failed runs. Remove the directory only after the process exits. Validate again if the source, version or hash changes. The runner leaves the mod and probes out of the player installation.

## Check other recipes

List every expected recipe in registration order in `.preview/recipes.json` inside the bound project. Use the internal mod name and item IDs from the current tModLoader build. This example matches the sample project.

```json
[{"owner":"EarthToClay","active":true,"product":133,"quantity":1,"ingredients":[{"type":2,"count":7}],"tiles":[],"conditions":0,"groups":[]}]
```

Run `node tools/headless-test/run.ts your_mods/clay_recipe recipes`. The probe compares the owner, output, ingredients, crafting stations, condition count and recipe groups. An empty list fails. Registration alone cannot verify ingredient consumption.

## Run regression tests

Run `node scripts/acceptance/tml.mjs <loader-directory> <existing-test-directory>` to copy the example, check registration, remove and restore it, then reopen the world in a fresh process. Run `node --test scripts/headless-runner.test.mjs` for offline checks.

## Credits

LabTick uses [HeadlessLink.cs](https://github.com/csyyywy/terraria-dev-skills/blob/59c857c24845d6f3f01a265df5d230a0d7a5bd00/terraria-headless-test/resources/bridge/HeadlessLink.cs) under the [MIT license](LabTick/HeadlessLink.LICENSE). This project developed the other probes and runners independently.
