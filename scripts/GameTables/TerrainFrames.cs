using System.Reflection;
using System.Text.Json;

// A synthetic patch of tiles, never a client, a generated world or a save.
// Keep the sampled source rectangles, not the installed textures or assemblies.
internal static class TerrainFrames
{
    public static object Export(Func<string, Type> type, Dictionary<string, object> tileObjects)
    {
        object Get(string name, string field) => type(name).GetField(field).GetValue(null);
        type("Framing").GetMethod("Initialize").Invoke(null, null);
        var grid = (Array)Get("Main", "tile");
        var tileType = type("Tile");
        for (int x = 92; x < 116; x++)
        for (int y = 92; y < 116; y++)
            grid.SetValue(Activator.CreateInstance(tileType), x, y);

        bool[] Flag(string name) => (bool[])Get("ID.TileID+Sets", name);
        var solid = (bool[])Get("Main", "tileSolid");
        var important = (bool[])Get("Main", "tileFrameImportant");
        var tileSize = (byte[])Get("Main", "tileLargeFrames");
        var wallSize = (byte[])Get("Main", "wallLargeFrames");
        // WorldGen.TileFrameCosmetic connects grass to one of Dirt, Mud or
        // the substrate in NeedsGrassFramingDirt. Sample both sides of the join.
        var grass = (bool[])Get("ID.TileID+Sets+Conversion", "Grass");
        var special = Flag("GrassSpecial");
        var extra = Flag("NeedsGrassFraming");
        var substrate = (int[])Get("ID.TileID+Sets", "NeedsGrassFramingDirt");
        var moss = (bool[])Get("Main", "tileMoss");
        var mossBrick = Flag("tileMossBrick");
        var soils = Enumerable.Range(0, solid.Length)
            .Where(i => grass[i] || special[i] || extra[i] || moss[i] || mossBrick[i])
            .ToDictionary(i => i, i => moss[i] ? 1 : mossBrick[i] ? 38 : special[i] ? 59 : substrate[i]);
        var truncates = Flag("TruncatesWalls");
        var truncatesWalls = Enumerable.Range(0, truncates.Length).Where(i => truncates[i]).ToArray();

        var tileMethod = type("WorldGen").GetMethod("TileFrameCosmetic");
        var wallMethod = type("Framing").GetMethod("WallFrame");
        var around = new[] { (-1,-1),(0,-1),(1,-1),(-1,0),(1,0),(-1,1),(0,1),(1,1) };
        var sides = new[] { (0,-1),(-1,0),(1,0),(0,1) };
        var patterns = new List<object>();
        var signatures = new Dictionary<string, int>();

        int Sample(int id, bool wall, int soil = -1, int turf = -1)
        {
            var dirs = wall ? sides : around;
            var radix = soil < 0 ? 2 : 3;
            int masks = (int)Math.Pow(radix, dirs.Length);
            // Wall centers repeat every three cells. Large frames also depend
            // on the coordinate classes in WorldGen and Framing.WallFrame.
            var (width, height) = (wall, wall ? wallSize[id] : tileSize[id]) switch {
                (false, 0) => (1,1), (false, 1) => (3,4), (false, 2) => (2,2),
                (true, 0) => (3,3), (true, 1) => (3,12), (true, 2) => (6,6),
                _ => throw new InvalidDataException("Unknown frame repeat")
            };
            var index = new byte[masks * width * height];
            var variants = new List<int[][]>();
            var known = new Dictionary<string, byte>();
            for (int cell = 0; cell < width * height; ++cell)
            {
                int x = 96 + cell % width, y = 96 + cell / width;
                dynamic center = grid.GetValue(x, y);
                center.active(!wall);
                center.type = (ushort)(wall ? 0 : id);
                center.wall = (ushort)(wall ? id : 0);
                for (int mask = 0; mask < masks; ++mask)
                {
                    int code = mask;
                    foreach (var (dx, dy) in dirs)
                    {
                        int state = code % radix;
                        code /= radix;
                        dynamic n = grid.GetValue(x + dx, y + dy);
                        n.active(!wall && state != 0);
                        n.type = (ushort)(wall ? 0 : radix == 2 ? id : state == 2 ? turf : soil);
                        n.wall = (ushort)(wall && state != 0 ? id : 0);
                    }
                    var choices = new int[3][];
                    for (byte v = 0; v < 3; v++)
                    {
                        if (wall)
                        {
                            center.wallFrameNumber(v);
                            wallMethod.Invoke(null, [x, y, false]);
                            choices[v] = [center.wallFrameX(), center.wallFrameY()];
                        }
                        else
                        {
                            center.frameX = center.frameY = (short)-1;
                            center.frameNumber(v);
                            tileMethod.Invoke(null, [x, y, (object)center, false]);
                            if (center.frameX < 0 || center.frameY < 0) return -1;
                            choices[v] = [center.frameX, center.frameY];
                        }
                    }
                    var key = JsonSerializer.Serialize(choices);
                    if (!known.TryGetValue(key, out byte group))
                    {
                        group = checked((byte)variants.Count);
                        known.Add(key, group);
                        variants.Add(choices);
                    }
                    index[cell * masks + mask] = group;
                }
            }
            var pattern = new { width, height, radix, index, variants };
            var signature = JsonSerializer.Serialize(pattern);
            if (!signatures.TryGetValue(signature, out int result))
            {
                result = patterns.Count;
                signatures.Add(signature, result);
                patterns.Add(pattern);
            }
            return result;
        }

        var tiles = new Dictionary<int, int>();
        for (int id = 0; id < solid.Length; ++id)
        {
            // Non-solid tiles also use TileFrameCosmetic. CactusFrame needs the whole cactus.
            if (important[id] || id == 80) continue;
            int pattern = soils.TryGetValue(id, out int soil) ? Sample(id, false, soil, id) : Sample(id, false);
            if (pattern >= 0) tiles[id] = pattern;
        }
        foreach (var group in soils.GroupBy(pair => pair.Value))
            tiles[group.Key] = group.Select(pair => Sample(group.Key, false, group.Key, pair.Key)).Distinct().Single();
        var walls = Enumerable.Range(1, wallSize.Length - 1).ToDictionary(id => id, id => Sample(id, true));
        var furniture = Furniture(type, grid, tileObjects);
        return new { tiles, walls, patterns, soils, truncatesWalls, furniture };
    }

    // Run after Mounts.Export, which initializes the glow mask references
    // used by e.g. Martian furniture without starting a graphics device.
    // TileObjectData describes saved frames. GetTileDrawData translates these
    // into a packed texture (e.g. chair style 51 wraps to the next column).
    static object Furniture(Func<string, Type> type, Array grid, Dictionary<string, object> tileObjects)
    {
        var drawingType = type("GameContent.Drawing.TileDrawing");
        var draw = drawingType.GetMethod("GetTileDrawData", BindingFlags.NonPublic | BindingFlags.Instance);
        var drawing = Activator.CreateInstance(drawingType, new object[] { null });
        var result = new Dictionary<int, object>();
        dynamic tile = grid.GetValue(110, 110);
        tile.active(true);
        foreach (dynamic obj in tileObjects.Values)
        {
            if (!obj.frameImportant) continue;
            int id = obj.id;
            tile.type = (ushort)id;
            // One byte per tile-objects.json cell in style/row/column order.
            // Most placements use just one or two distinct drawing offsets.
            var offsets = new List<int[]>();
            var index = new List<byte>();
            void Add(int[] offset)
            {
                int i = offsets.FindIndex(a => a == null ? offset == null : offset != null && a.SequenceEqual(offset));
                if (i < 0) { i = offsets.Count; offsets.Add(offset); }
                index.Add(checked((byte)i));
            }
            foreach (dynamic style in obj.styles)
            foreach (int[][] row in style.frames)
            foreach (int[] frame in row)
            {
                tile.frameX = (short)frame[0];
                tile.frameY = (short)frame[1];
                object[] args = [110, 110, (object)tile, (ushort)id, (short)frame[0], (short)frame[1],
                    null, null, null, null, null, null, null, null, null, null];
                try
                {
                    draw.Invoke(drawing, args);
                }
                catch (TargetInvocationException err) when (err.InnerException is NullReferenceException)
                {
                    // Some styles read live graphics resources (e.g., glow masks).
                    Add(null);
                    continue;
                }
                int x = (short)args[4] + (int)args[10], y = (short)args[5] + (int)args[11];
                int w = (int)args[6], h = (int)args[7], top = (int)args[8];
                Add([x - frame[0], y - frame[1], w, h, top]);
            }
            result[id] = new { offsets, index = index.ToArray() };
        }
        return result;
    }
}
