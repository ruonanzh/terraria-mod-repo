---
name: 2d-mount
description: Replace Terraria mount textures and compare the original and replacement with the same rider.
---

# Mount textures

Follow [2D art](../2d-art/SKILL.md) for approval and packaging.
Use [asset links](../../../docs/game-data/asset-links.tsv) to find the mount layers.
For the inventory icon, see [item art](../2d-item/SKILL.md).

Keep the original frame layout. Replace only the requested layers.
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

Check the rider position and the visible layers in the Art Card.
