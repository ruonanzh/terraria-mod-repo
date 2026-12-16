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

On 1.4.4.9+2026.10.3.1 the XML distinguishes information accessories. Check that distinction before choosing a hook.
A text search can match comments. In Terraria/Player.cs, UpdateEquips calls the loader for ordinary inventory and conditionally for the Void Bag.
The latter path also checks WorksInVoidBag. The hook alone cannot guarantee an effect in both locations.

Keep one copy of the item. Compare the effect with the item absent, in inventory, in the Void Bag and removed again.
Repeat with an item excluded by the bag condition. Record the build, caller, observed effect and any [version difference](traps.md).
If only the code was inspected, report client behavior as unverified.
