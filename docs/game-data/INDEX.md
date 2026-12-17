# Terraria game data for code mods

[Version and row counts](manifest.json) identify the Terraria and tModLoader builds used for this snapshot.
The tables record the base content loaded by tModLoader with no player mods. A separately installed Terraria release can have different IDs and recipes.

Each UTF-8 TSV file has a header and one record per line. The `key` column contains the internal name.
The `en` and `zh` columns contain runtime names in English and Simplified Chinese where available.
Missing names are blank. IDs include reserved entries. They do not establish that players can obtain an item.

## Tables

| File | Contents |
| --- | --- |
| [Items](items.tsv) | ItemID, stack limits, value, combat stats, consumables, placement and equipment slots |
| [Equipment](equipment.tsv) | Items with armor slots, accessories and mounts, including vanity equipment |
| [Foods](foods.tsv) | Items marked by ItemID.Sets.IsFood |
| [Recipes](recipes.tsv) | Output, quantities, ingredients, crafting stations, groups and conditions |
| [Recipe groups](recipe-groups.tsv) | Representative item and accepted alternatives |
| [NPCs](npcs.tsv) | NPC net IDs, including negative variants. The type column identifies the base type. |
| [Enemies](enemies.tsv) | NPCs with both friendly and critter flags false. Includes boss parts and special entities. |
| [Bosses](bosses.tsv) | NPCs with boss or countsAsBoss set. A fight can have multiple entries. |
| [Projectiles](projectiles.tsv) | ProjectileID, friendly and hostile flags, AI style, penetration, lifetime and collision |
| [Buffs](buffs.tsv) | BuffID, debuffs, pets and light pets |
| [Tiles](tiles.tsv) | TileID, including crafting stations and terrain |
| [Walls](walls.tsv) | WallID and housing flag |

Equipment, foods, enemies and bosses are filtered views. They share IDs with their parent tables.
Item width and height are gameplay dimensions. They can differ from PNG dimensions.
Values are raw runtime fields. Durations such as buffTime use ticks, with 60 ticks per second.
The pickup flag is ItemID.Sets.IsAPickup. For example, Heart (58) heals on pickup and does not enter the inventory.
A false pickup flag alone does not guarantee that a player can collect an item.

## Reading recipes

The recipe id is the registration index in this snapshot. The output column is the ItemID. Multiple recipes can produce the same item.
The ingredient format is `ID:key*quantity`. A vertical bar separates entries. Stations use TileID.
Conditions list localization keys. They do not encode arbitrary runtime predicates or item consumption callbacks.

For example, the Torch recipe uses Gel and Wood. Its Wood group allows substitutes listed in the recipe group table.
Group members are alternatives to the matching ingredient. They are not extra costs.
A registered recipe alone does not prove that players can obtain its ingredients.

Example queries from the repository root

```sh
rg -i 'SwiftnessPotion|Fake_Chest' docs/game-data/recipes.tsv
rg -w 'Heart|LifeCrystal' docs/game-data/items.tsv
rg -w 'Wood' docs/game-data/recipe-groups.tsv
```

## Refresh after a loader update

The exporter requires Node.js 24 or later and the .NET prerequisites in the [repository README](../../README.md).
It builds a temporary observer, starts a dedicated server in an isolated copy and records the tables after recipe registration.
The exporter replaces the current snapshot. Git history keeps older revisions.
The check command regenerates the snapshot in a temporary directory and reports any differences without writing to docs.

```sh
node scripts/export-game-tables.mjs "<tModLoader directory>" --check
node scripts/export-game-tables.mjs "<tModLoader directory>"
node --test scripts/test-game-tables.mjs
```

The manifest records SHA-256 hashes of UTF-8 table contents with LF line endings.
