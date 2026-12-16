# Observed differences

## NPC_32 has a different initial frame count

On Windows, the initial count in Main.cs is 6 in vanilla 1.4.6.2 (27049944) and 3 in tModLoader 1.4.4.9+2026.10.3.1.
Compare both frame tables and the target NPC.cs selection logic before reusing a sheet.
The initial count alone does not establish which frames appear during play.

## Closing a storage window and toggling a Void Bag

On tModLoader 1.4.4.9+2026.10.3.1, closing the storage window alone does not disable the UpdateEquips bag scan.
In UI/ItemSlot.cs, RightClick calls TryItemSwap at line 1362. Lines 1676 to 1679 swap 4131 (VoidLens) and 5325 (ClosedVoidBag).
Verify both constants in ID/ItemID.cs at lines 11056 and 13444. Only 4131 sets the inventory flag in Player.cs line 11351.
The swap can therefore affect inventory hooks even when the question mentions automatic pickup.
Compare closing the window, swapping the only bag and swapping back. Keep the stored item fixed.
This is a code finding. Client behavior and custom mod effects need separate checks.

## World chests can lose items on first load

On tModLoader 1.4.4.9+2026.10.3.1, a chest stack of clay fell from 12 to 10 on first load with a limit of 10.
Separate stacks of 10 and 2 stayed intact. The control stayed at 31 dirt. Total clay fell from 24 to 22.
After saving, reopening and mod removal, the limit returned to 9999 but the chest still held only 22 clay.

In IO/WorldFile.cs lines 1837 to 1854, LoadWorld_LastMinuteFixes calls FixAgainstExploits, which calls FixLoadedData on world chests.
Chest.cs line 3979 calls Item.FixAgainstExploit for each slot. Item.cs lines 50033 to 50035 reduce stacks above maxStack to that limit.
This test covered a world chest. Player inventory, other storage and custom migration logic need separate checks.
