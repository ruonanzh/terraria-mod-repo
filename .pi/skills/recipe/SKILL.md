---
name: recipe
description: Use to add a TerrariaModder crafting recipe for a vanilla or custom item and verify consumption.
---

For questions, explain the recipe without creating a project. For implementation, confirm the result, quantity, ingredients, counts and station. Follow [TerrariaModder](../terraria-modder/SKILL.md).

For vanilla items, verify ItemID constants in the installed build. Adapt [Clay Recipe](../../../reference/example_mod/clay_recipe/modder/ClayRecipe.cs). For a new result, follow [Item](../item/SKILL.md) first and use its persistent ID.

In Initialize, call ModContext.RegisterRecipe with a RecipeDefinition. Set Result, ResultStack and Ingredients. Omit Station for hand crafting. Otherwise check the station name in RecipeRegistrar and test both near and away from it.

Test with one ingredient short, exact amounts and one extra. Count materials and results in the inventory and on the cursor before and after crafting. Check a second craft. Spawning the result cannot verify crafting.

For a vanilla-only recipe, run it alone first. Repeat with a separate item mod. Compare recipe counts and actual consumption. If only the second run works, report the standalone failure and check AssetSystem and RecipeRegistrar. Never add a dummy item. Repeat with the recipe disabled to check restoration.
