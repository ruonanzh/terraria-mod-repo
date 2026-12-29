# Client checks

## Sprite sheets

On Terraria 1.4.6.2 build 27049944, Main.cs initially assigns six frames to NPC_32.
Check the current frame table and selection in NPC.cs before reusing a sheet.
The initial count alone does not establish which frames appear during play.

## A counter never appears

Use these steps only for an approved client test.

Check the selected project, manifest ID, version and Loaded state in the same run.
Enter a world and close the inventory. MintPing hides the counter in menus and while the inventory is open.
Compare the logged count with the visible count after changing the stack.
