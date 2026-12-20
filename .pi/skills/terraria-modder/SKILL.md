---
name: terraria-modder
description: Use for TerrariaModder code mods with custom items, recipes or live overlays.
---

For questions, explain the relevant API without creating a project. For implementation, identify the trigger, visible effect and when the effect must disappear. Use a Resource Pack for a static replacement.

Check the Core API with inspect_game_api and confirm implementation details with inspect_game_code. Use source=modder for both. Check Terraria types with source=vanilla.

Set the ID in manifest.json, version and entry_dll. For new items, follow [Item](../item/SKILL.md). For crafting, follow [Recipe](../recipe/SKILL.md).

For overlays, start from reference/example_mod/mint_ping/modder/. In ModBase.Initialize subscribe to FrameEvents.OnUIOverlay. Track world entry and exit through IModLifecycle. Clear state on exit and unsubscribe in Unload.

Run validate_mod after changes. Fix compilation errors before launch. When the player requests a test, use run_mod with source=validated and the complete modDirs list. Check the returned runId with status and logs. For an installed copy use source=installed. Each test starts with fresh saves. To repeat a test with the same saves, set reuseRunId to the original test ID. For regular play, open TerrariaModder.app and use F6. After the player closes the client, restart with an empty list to test deactivation.

Check for Loaded. Report loading and gameplay separately. For MintPing, check the count after changing the inventory, opening it and reentering the world. If only loading is confirmed, leave the visible effect unverified.
