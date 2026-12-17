---
name: recipe
description: Find, add, modify or disable Terraria crafting recipes. Choose ingredients, recipe groups, crafting stations and conditions for tModLoader mods.
---

# Crafting recipes

Use the [game data tables](../../../docs/game-data/INDEX.md) to find items, recipes and crafting stations.
For a question about an existing recipe, explain the ingredients, quantities, crafting stations and conditions in the player's language.

The C# examples below use `Terraria`, `Terraria.ID` and `Terraria.ModLoader`.

## Find an existing recipe

Search [recipes.tsv](../../../docs/game-data/recipes.tsv) by item name, internal key or output ID.
An item can have multiple recipes. It can also appear as an ingredient in other recipes.

For example, to find the Swiftness Potion recipe:

```sh
rg -w 'SwiftnessPotion' docs/game-data/recipes.tsv
```

The recipe produces one Swiftness Potion from Bottled Water, Blinkroot and Cactus at a bottle crafting station.

Use [items.tsv](../../../docs/game-data/items.tsv) to look up ingredient names and IDs.
Use [tiles.tsv](../../../docs/game-data/tiles.tsv) to identify crafting stations.

For recipes added by the current mod, read its C# source.

## Choose ingredients

When the player has not specified ingredients, choose materials that fit the item's theme, value and progression.

Look at similar vanilla recipes for suitable quantities and crafting stations.

Choose ingredients that players can obtain and keep in their inventory.
Check the `pickup` column in the item table.

For example, Heart (58) restores health immediately when collected.
A Life Crystal (29) can be stored and used as a crafting ingredient.

## Add a recipe

### For a new item

Use `CreateRecipe()` inside the item's `AddRecipes()` method.

For example, craft one new item from five Fallen Stars at a Work Bench.

```csharp
public override void AddRecipes()
{
    CreateRecipe()
        .AddIngredient(ItemID.FallenStar, 5)
        .AddTile(TileID.WorkBenches)
        .Register();
}
```

Use `CreateRecipe(3)` to produce three items per craft.

### For an existing item

Use `Recipe.Create()` inside a `ModSystem`.

For example, add a recipe that converts seven Dirt Blocks into one Clay Block without a crafting station.

```csharp
public sealed class ClayRecipes : ModSystem
{
    public override void AddRecipes()
    {
        Recipe.Create(ItemID.ClayBlock, 1)
            .AddIngredient(ItemID.DirtBlock, 7)
            .Register();
    }
}
```

Adding a recipe keeps the existing recipes available.

See the [complete example](../../../reference/example_mod/clay_recipe/src/EarthToClay/).

## Modify an existing recipe

Use `PostAddRecipes()` in a `ModSystem` to change registered recipes.

Match the intended output, ingredients and crafting station.
Use `recipe.Mod == null` to select vanilla recipes.

For example, change the vanilla Rope Coil recipe from ten Ropes to twelve.

```csharp
public sealed class RopeRecipes : ModSystem
{
    public override void PostAddRecipes()
    {
        for (int i = 0; i < Recipe.numRecipes; i++)
        {
            Recipe recipe = Main.recipe[i];

            if (recipe.Mod != null || recipe.Disabled)
                continue;

            if (!recipe.HasResult(ItemID.RopeCoil))
                continue;

            if (recipe.TryGetIngredient(ItemID.Rope, out Item rope))
                rope.stack = 12;
        }
    }
}
```

Common recipe changes:

| Change | Example |
| --- | --- |
| Add an ingredient | `recipe.AddIngredient(ItemID.Gel, 2)` |
| Remove an ingredient | `recipe.RemoveIngredient(ItemID.Gel)` |
| Change an ingredient quantity | `ingredient.stack = 5` |
| Change the output quantity | `recipe.createItem.stack = 3` |
| Replace the output | `recipe.ReplaceResult(ItemID.ClayBlock, 2)` |
| Add a crafting station | `recipe.AddTile(TileID.WorkBenches)` |
| Remove a crafting station | `recipe.RemoveTile(TileID.WorkBenches)` |

An existing recipe is already registered. Edit it directly.

## Disable a recipe

Use `DisableRecipe()` inside `PostAddRecipes()`.

For example, disable the vanilla recipe that makes Rope Coils from Rope.

```csharp
public override void PostAddRecipes()
{
    for (int i = 0; i < Recipe.numRecipes; i++)
    {
        Recipe recipe = Main.recipe[i];

        if (recipe.Mod == null &&
            recipe.HasResult(ItemID.RopeCoil) &&
            recipe.HasIngredient(ItemID.Rope))
        {
            recipe.DisableRecipe();
        }
    }
}
```

If the player wants to remove only one crafting method, preserve the other recipes for the same item.

## Recipe groups

A recipe group accepts interchangeable ingredients.

For example, the vanilla Torch recipe accepts different types of wood.

Search [recipe-groups.tsv](../../../docs/game-data/recipe-groups.tsv) for the available groups and their members.

Use `AddRecipeGroup()` when any member of a group is acceptable.

```csharp
CreateRecipe()
    .AddRecipeGroup(RecipeGroupID.Wood, 5)
    .AddIngredient(ItemID.Gel, 2)
    .Register();
```

Use `AddIngredient(ItemID.Wood, 5)` when the recipe requires ordinary Wood specifically.

## Crafting stations and conditions

Use `AddTile()` to require a nearby crafting station.
Omit it for recipes that players can craft by hand.

| Crafting station | Tile ID |
| --- | --- |
| Work Bench | `TileID.WorkBenches` |
| Furnace | `TileID.Furnaces` |
| Anvil | `TileID.Anvils` |
| Placed Bottle | `TileID.Bottles` |
| Cooking Pot | `TileID.CookingPots` |
| Demon Altar | `TileID.DemonAltar` |

Use `AddCondition()` for additional requirements.

| Requirement | Condition |
| --- | --- |
| Hardmode | `Condition.Hardmode` |
| Before Hardmode | `Condition.PreHardmode` |
| Near water | `Condition.NearWater` |
| Snow biome | `Condition.InSnow` |

For example, craft an item at an Anvil during Hardmode.

```csharp
CreateRecipe()
    .AddIngredient(ItemID.SoulofNight, 5)
    .AddTile(TileID.Anvils)
    .AddCondition(Condition.Hardmode)
    .Register();
```

## Test a recipe

Run `validate_mod` and follow the [server tests](../../../tools/headless-test/README.md) for recipe registration.

For a new recipe, check the output, ingredients, quantities, crafting stations and conditions.

For a modified or disabled recipe, check the affected crafting method and an unchanged alternative.

When testing actual crafting, check that the player receives the expected output and consumes the correct materials.
Try again with one ingredient missing or outside the required crafting station's range.

Report recipe registration and actual crafting separately.
