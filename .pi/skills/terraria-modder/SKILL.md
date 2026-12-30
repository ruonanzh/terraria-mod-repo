---
name: terraria-modder
description: Create or change TerrariaModder C# mods for Terraria. Covers runtime behavior, overlays, items and recipes.
---

# TerrariaModder code mods

Use this guide for gameplay changes. For an existing texture or label alone, use a Resource Pack.
Follow [mod-creator](../mod-creator/SKILL.md) for the proposal, approval and delivery.

## Start with the closest example

Keep the C# files and `manifest.json` under `modder/` in the bound project.
Adapt the [manifest](../../../reference/example_mod/mint_ping/modder/manifest.json). Set `entry_dll` to the DLL filename.
Choose a new manifest `id` for a new mod. Keep the same `id` for updates.

| Request | Example | What to adapt |
| --- | --- | --- |
| Show a live value | [MintPing](../../../reference/example_mod/mint_ping/modder/MintPing.cs) | The event, value and visibility conditions |
| Add an item | [Mint Blade](../../../reference/example_mod/mint_blade/modder/MintBlade.cs) | The item key, stats, texture and way to obtain it |
| Add a recipe for an existing item | [Clay Recipe](../../../reference/example_mod/clay_recipe/modder/ClayRecipe.cs) | The result, ingredients and station |

## Find the relevant code

Use [Game Inspector](../game-inspector/SKILL.md) for open questions.
Check Terraria for game behavior and Core for events and registration.
Follow the relevant call only as far as needed.

Example: find the game field that distinguishes day from night.

`inspect_game_api`

```json
{"source":"vanilla","action":"search","target":"Terraria.Main.dayTime","limit":3}
```

Example: check how Core registers a recipe.

`inspect_game_api`

```json
{"source":"modder","action":"search","target":"TerrariaModder.Core.ModContext.RegisterRecipe","limit":3}
```

Example: find how the fork resolves a crafting station.

`inspect_game_code`

```json
{"source":"modder","action":"search","target":"ResolveTileType(","context":2,"limit":3}
```

## Implement the change

For a `ModBase` entry, read `Id` in `Initialize`, after the loader binds the manifest.
Subscribe to events in `Initialize` and unsubscribe in `Unload`.
Use `IModLifecycle` to reset world state on entry and exit.
For a HUD, follow the requested visibility rules. MintPing hides its counter when the inventory opens.

For a new item, call `context.RegisterItem` with a local key and an `ItemDefinition`.
Stop if registration fails. Register the item before its recipe.
Keep the manifest ID and local key stable. Together they form the saved ID, such as `mint-blade:blade`.
Use runtime type numbers only in the current run. Look them up in `OnContentReady`.
For a custom [item texture](../2d-item/SKILL.md), use a path relative to `modder/`, such as `assets/MintBlade.png`.

Example: in `Initialize`, craft one Clay Block from seven Dirt Blocks by hand.
Use `TerrariaModder.Core.Assets`. Check vanilla IDs in `Terraria.ID.ItemID`.

```csharp
context.RegisterRecipe(new RecipeDefinition
{
    Result = "133",
    ResultStack = 1,
    Ingredients = { { "2", 7 } }
});
```

For a station, use its `TileID` field name, such as `WorkBenches`.
A queued recipe does not prove that the player can craft it.
See [runtime notes](../../../docs/modder.md) for loading and save behavior.
