---
name: 2d-tile
description: Inspect and replace Terraria tile and furniture sprites while preserving neighboring styles.
---

# Terraria tiles and furniture

Follow [2D art](../2d-art/SKILL.md) for approval, integration and validation.

Check the placing item, tile registration, adjacency, direction, anchor, drop and style in code.
Use [sheet mapping](../2d-sheet/SKILL.md) to assemble and check changes. Keep other styles and gaps unchanged.
Verify the layout against the PNG and draw calls before editing.

Tiles_59 has 16 columns and 15 rows. The stride is 18 by 18 and each sample is 16 by 16.
For the first pair of chairs in Tiles_15, use the 36 by 40 region at the origin. The row heights are 16 and 18.

For an approved client test, compare adjacent and isolated placements, both directions, world reload and recovered item counts.
If a cell is misplaced, repair its mapping. After the repair, check the neighboring styles again.
