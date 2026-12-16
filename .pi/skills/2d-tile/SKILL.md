---
name: 2d-tile
description: Inspect and replace Terraria tile and furniture sprites while preserving neighboring styles.
---

# Terraria tiles and furniture

Follow [2D art](../2d-art/SKILL.md) for approval, integration and validation.

Check the placing item, tile registration, adjacency, direction, anchor, drop and style in code.
Use [sheet mapping](../2d-sheet/SKILL.md) to assemble and check changes. Keep other styles and gaps unchanged.
Verify the layout on the installed build before using these examples.

Replace every value in angle brackets before calling `generate_2d_asset`.
Use workspace-relative paths for files in the bound mod directory. For extracted originals, use the PNG path returned by `find_game_asset`.

| Placeholder | Value |
| --- | --- |
| `your_mods/<mod_directory_name>` | The bound mod directory. |
| `<tile_sheet_png>` | The complete original Tiles_59 PNG extracted for this build. |
| `<chair_sheet_png>` | The complete original Tiles_15 PNG extracted for this build. |

On Windows 1.4.6.2 build 27049944, Tiles_59 is 288 by 270. Check edges and gaps before recoloring.

```json
{"action":"refs","type":"static","modDir":"your_mods/<mod_directory_name>","reference":"<tile_sheet_png>","sheet":{"build":"1.4.6.2/27049944","template":"tile","columns":16,"rows":15,"step":[18,18],"sample":[16,16]}}
```

For the first chair pair in Tiles_15 (72 by 2038), region limits sampling to the selected style. Keep the full PNG.

```json
{"action":"refs","type":"static","modDir":"your_mods/<mod_directory_name>","reference":"<chair_sheet_png>","sheet":{"build":"1.4.6.2/27049944","template":"furniture","columns":2,"rows":2,"step":[18,18],"sample":[16,16],"rowHeights":[16,18],"region":[0,0,34,36],"states":[{"name":"left","frames":[0,2]},{"name":"right","frames":[1,3]}]}}
```

Compare adjacent and isolated placements, both directions, world reload and recovered item counts.
If a cell is misplaced, repair its mapping and verify neighboring styles again.
