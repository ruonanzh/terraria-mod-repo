# Investigate a tModLoader hook

Choose a request in the [task map](../reference/tmodloader-wiki/INDEX.md). The [hook guide](https://github.com/tModLoader/tModLoader/wiki/Basic-tModLoader-Modding-Guide#hook-usage-example) explains when a hook runs.
Offline, use the same map, the XML shipped with the installation and the two local tools below.
Match the build before relying on a signature or a caller. If the code index is stale, follow the tool's recovery instructions.

## Does an inventory effect work inside the Void Bag?

| Question | Local tool | Arguments |
|---|---|---|
| Which hook covers this effect? | inspect_game_api | `{"source":"tml","action":"decompile","target":"Terraria.ModLoader.ModItem","member":"UpdateInventory"}` |
| Who calls it? | inspect_game_code | `{"source":"tml","action":"search","target":"ItemLoader.UpdateInventory("}` |
| Which conditions guard each call? | inspect_game_code | `{"source":"tml","action":"body","target":"Terraria.Player","member":"UpdateEquips"}` |
| Which ID identifies the closed item? | inspect_game_code | `{"source":"tml","action":"search","target":"ClosedVoidBag = 5325"}` |
| Which ID passes the inventory gate? | inspect_game_code | `{"source":"tml","action":"search","target":"VoidLens = 4131"}` |
| What changes when the player toggles the item? | inspect_game_code | `{"source":"tml","action":"body","target":"Terraria.UI.ItemSlot","member":"TryItemSwap"}` |

On 1.4.4.9+2026.10.3.1 the XML distinguishes information accessories. Check that distinction before choosing a hook.
A text search can match comments. In Terraria/Player.cs, UpdateEquips calls the loader for ordinary inventory and conditionally for the Void Bag.
Check two independent conditions in Player.cs lines 11341 to 11382. Both ranges below include their endpoints.

1. At least one slot in `inventory[0..57]` must contain type 4131 (VoidLens). Slot 58 cannot set this flag.
2. For each slot in `bank4.item[0..39]`, the stored item's type must pass `ItemID.Sets.WorksInVoidBag`. Check the current set and any mod overrides.

Closing the storage window alone leaves the item type unchanged. UpdateEquips does not test window visibility.
Right-clicking the bag in inventory swaps 4131 and 5325 (ClosedVoidBag). With only 5325 present, this loop skips the stored items.
If another 4131 remains in the scanned slots, the loop still runs. See the [item swap evidence](traps.md).
Passing both checks allows the loader call. Inspect the specific mod for further conditions or a separate inventory scan.

Keep one copy of the item. Compare the effect with the item absent, in inventory, in the Void Bag and removed again.
Repeat with an item excluded by the bag condition. Record the build, caller, observed effect and any [version difference](traps.md).
If only the code was inspected, report client behavior as unverified.

## Lowering a stack limit

Warn the player before proposing a decrease. The first load with a lower limit can discard excess items in world chests.
Disabling the mod later cannot recover items already lost in a saved world. See the [chest test](traps.md#world-chests-can-lose-items-on-first-load).

- Back up worlds and players while the game is closed. Keep the original backups separate.
- Split every affected stack to the new limit or less before enabling the mod or lowering the setting. Include inventory and chests.
- If the player cannot check all affected storage, recommend keeping the current limit. Do not automate migration or write to real saves.
- Test on disposable copies only. Compare one oversized stack, the same quantity split in advance and an unchanged item.
- Count totals before the change, on first load, after saving and reopening, and after disabling. If counts fall, stop and preserve the backups.
