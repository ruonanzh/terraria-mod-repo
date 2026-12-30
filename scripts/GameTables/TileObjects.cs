// Adapted from tmodloader-mod-repo/scripts/GameTables/TileObjects.cs.
// Use the loaded vanilla assembly for both placement data and tile entity IDs.
internal static class TileObjects
{
    public static Dictionary<string, object> Export(
        IEnumerable<(int id, string key, bool frameImportant)> tiles,
        IEnumerable<(int tile, int style)> placements,
        Func<int, int, int, dynamic> getData, dynamic manager, bool[] signs)
    {
        var entities = new Dictionary<Type, int>();
        for (int i = 0; manager.GenerateInstance(i) is object entity; i++)
            entities.Add(entity.GetType(), i);

        var styles = placements.Where(p => p.tile >= 0 && p.style >= 0).ToLookup(p => p.tile, p => p.style);
        var result = new Dictionary<string, object>();
        int closedDoor = tiles.Single(t => t.key == "ClosedDoor").id;
        foreach (var (id, key, frameImportant) in tiles)
        {
            var data = getData(id, 0, 0);
            if (data == null) continue;
            // The placement hook identifies the record, including tile entities that also act as containers.
            Delegate hook = data.HookPostPlaceMyPlayer.hook;
            var owner = hook?.Method.DeclaringType;
            object record = null;
            if (signs[id]) record = new { kind = "Sign" };
            else if (owner?.FullName == "Terraria.Chest") record = new { kind = "Chest" };
            else if (owner != null && entities.TryGetValue(owner, out int type))
                record = new { kind = "TileEntity", type, name = owner.Name };

            // Door items place the closed tile. Opening it preserves the material.
            bool door = key == "OpenDoor";
            var variants = new List<object>();
            foreach (int style in styles[door ? closedDoor : id].Append(0).Distinct().Order())
            {
                var primary = getData(id, style, 0);
                if (primary == null) continue;
                for (int alternate = 0; ; alternate++)
                {
                    var variant = getData(id, style, alternate);
                    // After the final alternate GetTileData returns the primary object again.
                    if (alternate > 0 && ReferenceEquals(variant, primary)) break;
                    int[] specific = variant.SpecificRandomStyles;
                    var offsets = specific?.Select(s => s - style)
                        ?? Enumerable.Range(0, Math.Max(1, (int)variant.RandomStyleRange));
                    foreach (int random in offsets)
                        variants.Add(Describe(door, variant, style, alternate, random));
                }
            }
            result.Add("Terraria/" + key, record == null
                ? new { id, frameImportant, styles = variants }
                : new { id, frameImportant, record, styles = variants });
        }
        return result;
    }

    private static object Anchor(dynamic a) => a.tileCount == 0 ? null :
        new { type = a.type.ToString(), start = a.checkStart, width = a.tileCount };

    private static object Describe(bool door, dynamic data, int style, int alternate, int random)
    {
        // TileObject.Place uses the placement wrap, not the preview's visual overrides.
        int slot = data.CalculatePlacementStyle(style, alternate, random);
        int line = 0;
        if (data.StyleWrapLimit > 0)
        {
            line = slot / data.StyleWrapLimit * data.StyleLineSkip;
            slot %= data.StyleWrapLimit;
        }
        int x = data.CoordinateFullWidth * (data.StyleHorizontal ? slot : line);
        int y = data.CoordinateFullHeight * (data.StyleHorizontal ? line : slot);
        string direction = data.Direction.ToString();
        // WorldGen.OpenDoor stores the hinge on the X axis.
        if (door)
        {
            x = style / 36 * 72 + (direction == "PlaceLeft" ? 36 : 0);
            y = style % 36 * 54;
        }
        var frames = new int[data.Height][][];
        for (int row = 0; row < data.Height; row++)
        {
            frames[row] = new int[data.Width][];
            for (int col = 0; col < data.Width; col++)
                frames[row][col] = new int[] { x + col * (data.CoordinateWidth + data.CoordinatePadding), y };
            y += data.CoordinateHeights[row] + data.CoordinatePadding;
        }
        return new {
            style, alternate, random, width = data.Width, height = data.Height,
            origin = new[] { data.Origin.X, data.Origin.Y }, direction, frames,
            anchorTop = Anchor(data.AnchorTop), anchorBottom = Anchor(data.AnchorBottom),
            anchorLeft = Anchor(data.AnchorLeft), anchorRight = Anchor(data.AnchorRight),
            anchorWall = data.AnchorWall, waterPlacement = data.WaterPlacement.ToString(),
            lavaPlacement = data.LavaPlacement.ToString()
        };
    }
}
