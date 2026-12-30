---
name: world-generation
description: Generate Terraria worlds, search seeds, compare terrain and keep the selected worlds.
---

# World generation

For an existing project world or a World Editor selection, follow [world editing](../world-edit/SKILL.md).

## Plan the world

Follow [mod creation](../mod-creator/SKILL.md). For advice alone, answer from evidence without creating a project.
Keep the requested size, difficulty, evil and seed. Name the defaults you choose.
For a building site near spawn, check slopes, open ground and nearby water.

Wait for design approval before generating worlds.

## Generate candidates

Run the [generation commands](../../../tools/world/README.md#generate-and-select-a-world) from the workspace root.
The isolated Terraria server creates the world without hosting a game.

Example: compare two random seeds.

```sh
node tools/world/generate.ts "your_mods/<project>" --count 2 --name "Lake House"
```

Example: use a complete seed for a small Skyblock world on build 27049944.

```sh
node tools/world/generate.ts "your_mods/<project>" --seed "1.1.1.256.314159" --name "Sky Garden"
```

A complete seed can override menu settings. Check the result in `snapshot.json`.

## Compare and select

Use `map.png` for the terrain and `spawn.png` for the starting area.
Use `survey.json` for estimates of ground height, surface biomes and water bodies.
Select the evidence that answers the request. Compare candidates with the same criteria.
Report any unmet conditions.

Adapt a [query example](../../../tools/world/README.md#read-a-world) for other conditions.
For example, find dry rectangles and check the surrounding terrain for cave openings.

```sh
node tools/world/examples/find-cave.mjs "<candidate_directory>" 100 50
```

If the player needs to choose, compare the maps on a [Mod Page](../mod-page/SKILL.md).
Wait for their choice. If the approved plan identifies one world, select it directly.

```sh
node tools/world/generate.ts "your_mods/<project>" --select "<candidate_id>"
```

Each selected world has its own directory. Keep the returned manifest path.
For buildings or terrain changes, continue with [world editing](../world-edit/SKILL.md).
Otherwise, [check and deliver](../world-edit/SKILL.md#check-and-deliver) the selected world.
Explain which changes a seed alone cannot reproduce.
