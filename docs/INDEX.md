# Terraria references

## Game data

The [game data index](game-data/INDEX.md) explains the fields, units and [snapshot versions](game-data/manifest.json).
These tables cover base content loaded by tModLoader without player mods.

| Question | Tables |
| --- | --- |
| What is the item ID, stack limit, pickup behavior or equipment slot? | [Items](game-data/items.tsv), [equipment](game-data/equipment.tsv), [foods](game-data/foods.tsv) |
| What makes this item? Which ingredients can substitute for each other? | [Recipes](game-data/recipes.tsv), [recipe groups](game-data/recipe-groups.tsv), [crafting stations and tiles](game-data/tiles.tsv) |
| Which NPC or variant matches the request? | [NPCs](game-data/npcs.tsv), [enemies](game-data/enemies.tsv), [bosses](game-data/bosses.tsv) |
| Which effect, projectile or wall does the item use? | [Buffs](game-data/buffs.tsv), [projectiles](game-data/projectiles.tsv), [walls](game-data/walls.tsv) |

## Modding wiki

| Question | Reference |
| --- | --- |
| Which hook fits the requested change? | [tModLoader task map](../reference/tmodloader-wiki/INDEX.md) with API links, ExampleMod code and in-game checks |
| When does a hook run? | [Local hook investigation](tml.md) with an inventory and Void Bag example |
| What can go wrong when reducing a stack limit? | [Save precautions](tml.md#lowering-a-stack-limit) |
| Which behaviors differ from expectations? | [Observed differences](traps.md) |

## Examples and tests

- [Gameplay mod](../reference/example_mod/clay_recipe/src/EarthToClay/) for a recipe with DirtBlock and ClayBlock.
- [Vanilla pack](../reference/example_mod/resource_pack/pack/) for an English menu label.
- [Server tests](../tools/headless-test/README.md) for recipe registration and world state.
