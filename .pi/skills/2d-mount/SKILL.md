---
name: 2d-mount
description: Replace Terraria mount textures and compare the original and replacement with the same rider.
---

# Mount textures

Follow [2D art](../2d-art/SKILL.md) for approval and packaging.
Use [asset links](../../../docs/game-data/asset-links.tsv) to find the mount layers.
For the inventory icon, see [item art](../2d-item/SKILL.md).

Keep the original frame layout.
For a complete recolor, include all visible parts of the mount.
For a partial recolor, change only the requested parts.
The body and wings can use different frames.

Example: find the body and wings of the Bee Mount.

`find_game_asset`

```json
{"action":"preview","keys":["Images/Mount_Bee","Images/Mount_BeeWings"]}
```

Example: preview the replacement body with the original wings.

`preview_2d_asset`

```json
{"type":"mount","source":"your_mods/bee/pack/Content/Images/Mount_Bee.png"}
```

## Recolor a complete mount

Example: recolor the wolf from Lilith's Necklace in violet.
The body and head use separate sprite sheets.
Use the same gradient for both.

`find_game_asset`

```json
{"action":"batch","keys":["Images/Extra_253","Images/Extra_254"]}
```

Use the PNG paths from the returned manifest.

`process_2d_asset`

```json
{
  "action":"recolor",
  "source":"<wolf_body_png>",
  "mode":"gradient",
  "gradient":["#211140","#75389D","#D471C4","#FFE2DD"],
  "out":"your_mods/wolf/pack/Content/Images/Extra_253.png"
}
```

`process_2d_asset`

```json
{
  "action":"recolor",
  "source":"<wolf_head_png>",
  "mode":"gradient",
  "gradient":["#211140","#75389D","#D471C4","#FFE2DD"],
  "out":"your_mods/wolf/pack/Content/Images/Extra_254.png"
}
```

Preview both replacement layers together.

`preview_2d_asset`

```json
{"type":"mount","source":"your_mods/wolf/pack/Content/Images/Extra_253.png"}
```

Check the visible layers in the Art Card.
Check the rider position when the rider is visible.
