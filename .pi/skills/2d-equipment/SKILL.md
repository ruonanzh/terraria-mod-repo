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

Example: preview the back of the Red Cape with its front layer.

`preview_2d_asset`

```json
{"type":"wearable","source":"your_mods/cape/pack/Content/Images/Acc_Back_5.png"}
```

Another layer can hide the change in a standing pose. Check the walking poses when needed.
If the layer order or pose is unclear, check `PlayerDrawSet` and `PlayerDrawLayers`.
