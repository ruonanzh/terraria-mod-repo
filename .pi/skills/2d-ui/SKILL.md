---
name: 2d-ui
description: Replace Terraria interface textures, including inventory slots, resource bars, cursors, menus and minimap frames.
---

# Interface textures

Follow [2D art](../2d-art/SKILL.md) for approval and packaging.
Use [UI textures](../../../docs/game-data/ui.tsv) to find the control and its states.

For inventory icons, see [item art](../2d-item/SKILL.md).
For text, see [localization](../localization/SKILL.md).

## Find the original textures

Some controls use different textures for different states.
Some textures appear in several menus.

Example: compare the default inventory slot, the first ten inventory slots,
the selected hotbar slot and a favorite item slot.

`find_game_asset`

```json
{
  "action": "preview",
  "keys": [
    "Images/Inventory_Back",
    "Images/Inventory_Back9",
    "Images/Inventory_Back14",
    "Images/Inventory_Back10"
  ]
}
```

Example: compare health textures from three display styles.

`find_game_asset`

```json
{
  "action": "preview",
  "keys": [
    "Images/Heart",
    "Images/UI/PlayerResourceSets/FancyClassic/Heart_Fill",
    "Images/UI/PlayerResourceSets/HorizontalBars/HP_Fill"
  ]
}
```

Example: extract the default minimap frame and its buttons.

`find_game_asset`

```json
{
  "action": "batch",
  "keys": [
    "Images/UI/Minimap/Default/MinimapFrame",
    "Images/UI/Minimap/Default/MinimapButton_Reset",
    "Images/UI/Minimap/Default/MinimapButton_ZoomIn",
    "Images/UI/Minimap/Default/MinimapButton_ZoomOut"
  ]
}
```

## Recolor and preview

Use [static images](../2d-static/SKILL.md#recolor-offline) to recolor the requested textures.
Keep the original dimensions, transparent areas and button positions.

Terraria uses Inventory_Back14 for the active hotbar slot and other highlights.
Inventory_Back20 can show the retained hotbar slot during a temporary selection.

Example: recolor the shared gold highlight in mint green.

`process_2d_asset`

```json
{
  "action": "recolor",
  "source": "<inventory_back14_png>",
  "mode": "gradient",
  "gradient": ["#10251D", "#49BE98", "#BAFFE6"],
  "out": "your_mods/mint/.preview/hotbar_v1.png"
}
```

Example: compare the result with the original slot.

`preview_2d_asset`

```json
{
  "type": "image",
  "source": "your_mods/mint/.preview/hotbar_v1.png",
  "compareKey": "Images/Inventory_Back14"
}
```

Terraria can apply color and opacity when it draws the interface.

## Check shared use

If the control or state is unclear, check the drawing code.

Example: find where Terraria uses the selected hotbar texture.

`inspect_game_code`

```json
{"action":"search","target":"TextureAssets.InventoryBack14","context":4}
```

A Resource Pack changes the appearance.
For new controls, positions or behavior, see [TerrariaModder](../terraria-modder/SKILL.md).
