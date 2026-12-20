---
name: item
description: Use to add a TerrariaModder item or weapon and check its appearance, behavior and save identity.
---

For questions, explain the relevant fields without creating a project. For a texture change alone, follow [Item art](../2d-item/SKILL.md).

For a new item, confirm its persistent ID, display name, stats, stack limit, texture and acquisition method. Follow [TerrariaModder](../terraria-modder/SKILL.md). Adapt [Mint Blade](../../../reference/example_mod/mint_blade/modder/MintBlade.cs).

In Initialize, pass the local key and an ItemDefinition to ModContext.RegisterItem. Stop if registration fails. The manifest ID and key form the persistent ID, such as `mint-blade:blade`. Keep both stable across display name changes. Use the runtime type only for diagnostics in the current run.

Follow [Item art](../2d-item/SKILL.md) to check the texture. For a custom PNG, set Texture to its exact path under assets/ relative to modder/. For crafting, follow [Recipe](../recipe/SKILL.md) after item registration.

Check the inventory icon, dropped item and held sprite against the intended texture. Reject a placeholder. For weapons, check actual use, damage and knockback separately. Save one item in the inventory and another in a chest. Restart and compare counts, favorites and nearby vanilla items. Follow the [save checks](../../../docs/modder.md) before claiming recovery. Report missing evidence.
