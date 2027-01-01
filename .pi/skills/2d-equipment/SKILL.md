---
name: 2d-equipment
description: Replace armor and accessory textures displayed on the player.
---

# Equipment textures

Follow [2D art](../2d-art/SKILL.md) for approval and packaging.
Use [equipment.tsv](../../../docs/game-data/equipment.tsv) to identify the slot and [item art](../2d-item/SKILL.md) for the inventory icon.
For example, Copper Chainmail uses `Images/Item_80` for the icon and `Images/Armor/Armor_1` on the player.

[Recolor](../2d-static/SKILL.md#recolor-offline) each requested layer. Preserve empty cells and separate glow layers.
On the 360 × 224 coat sheet, columns 0 and 1 contain torso and shoulder parts.
Columns 2 through 6 contain arm poses. Columns 7 and 8 contain stretch poses.

Terraria combines these parts for each player pose.
A player pose number is different from a cell number on the coat sheet.

Example: compare the complete coat sheets.

`preview_2d_asset`

```json
{"type":"image","source":"your_mods/copper/.preview/coat_v1.png","compareKey":"Images/Armor/Armor_1"}
```

Example: compare the original and replacement Copper Chainmail on the same character.

`preview_2d_asset`

```json
{"type":"wearable","source":"your_mods/copper/.preview/coat_v1.png","key":"Images/Armor/Armor_1"}
```

## Preview player poses

Use the Wearable Art Card to compare movement.
Use the reported player pose numbers for a closer look.

Example: check the sleeve during a sword swing.

`preview_2d_asset`

```json
{"type":"wearable","source":"your_mods/moon/.preview/armor_v2.png","key":"Images/Armor/Armor_3","frame":2}
```

Example: check the shoulder while walking.

`preview_2d_asset`

```json
{"type":"wearable","source":"your_mods/moon/pack/Content/Images/Armor/Armor_3.png","frame":14}
```

Example: check the armor while jumping.

`preview_2d_asset`

```json
{"type":"wearable","source":"your_mods/moon/pack/Content/Images/Armor/Armor_3.png","frame":5}
```

Example: preview the back of the Red Cape with its front layer.

`preview_2d_asset`

```json
{"type":"wearable","source":"your_mods/cape/pack/Content/Images/Acc_Back_5.png"}
```

Another layer can hide the change in a standing pose.

For other actions, check `Player.PlayerFrame` for pose selection.
Check `PlayerDrawSet` and `PlayerDrawLayers` for layer order.

Example: find how Terraria selects player poses.

`inspect_game_api`

```json
{"source":"vanilla","action":"decompile","target":"Terraria.Player","member":"PlayerFrame"}
```

Use the returned Animation preview to show the equipment in motion.
