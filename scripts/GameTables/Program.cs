using System.Reflection;
using System.Runtime.Loader;
using System.Text.Json;
using System.Text.RegularExpressions;

if (args.Length != 2) throw new ArgumentException("Usage: GameTables <Terraria.exe> <output.json>");
var path = Path.GetFullPath(args[0]);
var context = AssemblyLoadContext.Default;
var game = context.LoadFromAssemblyPath(path);
context.Resolving += (_, name) => {
    // Use Terraria's embedded libraries, then adjacent platform dependencies (FNA or XNA).
    var file = name.Name + ".dll";
    var resource = game.GetManifestResourceNames().FirstOrDefault(n => n.EndsWith("." + file, StringComparison.Ordinal));
    if (resource != null) {
        using var stream = game.GetManifestResourceStream(resource);
        return context.LoadFromStream(stream);
    }
    var adjacent = Path.Combine(Path.GetDirectoryName(path), file);
    return File.Exists(adjacent) ? context.LoadFromAssemblyPath(adjacent) : null;
};

Type T(string type) => game.GetType("Terraria." + type, true);
dynamic Get(string type, string field) => T(type).GetField(field).GetValue(null);
dynamic Call(string type, string method, params object[] args) =>
    T(type).GetMethod(method, BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static).Invoke(null, args);

// Initialize only the data used by the art tables. Never run Program.Main,
// construct a game client, initialize social services or load a save.
T("Program").GetField("SavePath").SetValue(null, Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString()));
T("Main").GetField("dedServ").SetValue(null, true);
T("Main").GetField("rand").SetValue(null, Activator.CreateInstance(T("Utilities.UnifiedRandom"), 0));
// Several item defaults read the local player's colors.
((Array)Get("Main", "player")).SetValue(Activator.CreateInstance(T("Player")), (int)Get("Main", "myPlayer"));
var language = Get("Localization.LanguageManager", "Instance");
language.SetLanguage("en-US");
Call("Lang", "InitializeLegacyLocalization");
Call("Main", "InitializeItemAnimations");
Call("Animation", "Initialize");
Call("DataStructures.TileEntity", "InitializeAll");
Call("ObjectData.TileObjectData", "Initialize");
Call("Main", "Initialize_TileAndNPCData1");
Call("Main", "Initialize_TileAndNPCData2");
Call("ID.ContentSamples", "Initialize");

IEnumerable<(int id, string key)> Entries(string type, int first = 1)
{
    var search = Get("ID." + type + "ID", "Search");
    int count = Get("ID." + type + "ID", "Count");
    for (int id = first; id < count; ++id)
        yield return (id, search.GetName(id));
}

// MusicID has constants but no Search dictionary. Omit None and Count.
var music = T("ID.MusicID").GetFields(BindingFlags.Public | BindingFlags.Static)
    .Where(f => f.IsLiteral && f.FieldType == typeof(int) && f.Name is not ("Count" or "None"))
    .Select(f => new { id = (int)f.GetRawConstantValue(), key = f.Name })
    .OrderBy(row => row.id).ToArray();

// LegacySoundStyle.Style picks a random variant. Enumerate the full range instead.
var soundFields = T("ID.SoundID").GetFields(BindingFlags.Public | BindingFlags.Static);
var soundTypes = soundFields.Where(f => f.IsLiteral && f.FieldType == typeof(int))
    .ToDictionary(f => (int)f.GetRawConstantValue(), f => f.Name);
var legacy = T("Audio.LegacySoundStyle");
var firstStyle = legacy.GetField("_style", BindingFlags.NonPublic | BindingFlags.Instance);
var soundStyles = soundFields.Where(f => f.FieldType == legacy).SelectMany(f => {
    dynamic sound = f.GetValue(null);
    int first = (int)firstStyle.GetValue((object)sound);
    return Enumerable.Range(first, (int)sound.Variations).Select(style => new {
        name = f.Name, type = soundTypes[(int)sound.SoundId], style,
        custom = sound.IsTrackable ? (string)Call("ID.SoundID", "GetTrackableLegacySoundPath", style) : null
    });
}).ToArray();

var itemSamples = Get("ID.ContentSamples", "ItemsByType");
var deprecated = Get("ID.ItemID+Sets", "Deprecated");
var food = Get("ID.ItemID+Sets", "IsFood");
var animations = Get("Main", "itemAnimations");
// Player overrides placeStyle for leashed critters before choosing the anchor.
var anchor = T("GameContent.Tile_Entities.TECritterAnchor").GetMethod("GetLeashedCritterPrototype");
int PlacementStyle(int id, dynamic item) => item.createTile == 724
    ? (int)((dynamic)anchor.Invoke(null, [id])).anchorStyle : (int)item.placeStyle;
var items = Entries("Item").Select(row => {
    var (id, key) = row;
    var i = itemSamples[id];
    return new {
        id, key, i.createTile, i.createWall, i.buffType, i.shoot, i.useAmmo, i.mountType,
        food = food[id], i.accessory, i.headSlot, i.bodySlot, i.legSlot, i.wingSlot,
        animationFrameCount = animations[id]?.FrameCount ?? 1,
        placeStyle = PlacementStyle(id, i), deprecated = deprecated[id],
        accessorySlots = new {
            i.handOnSlot, i.handOffSlot, i.backSlot, i.frontSlot, i.shoeSlot, i.waistSlot,
            i.shieldSlot, i.neckSlot, i.faceSlot, i.balloonSlot, i.beardSlot
        }
    };
}).ToArray();
var npcSamples = Get("ID.ContentSamples", "NpcsByNetId");
var bossFlags = Get("ID.NPCID+Sets", "ShouldBeCountedAsBossForBestiary");
var npcFrames = Get("Main", "npcFrameCount");
var npcs = Entries("NPC").Select(row => {
    var n = npcSamples[row.id];
    return new { row.id, row.key, n.type, n.boss, countsAsBoss = bossFlags[n.type], npcFrameCount = npcFrames[n.type] };
}).ToArray();
var projectileSamples = Get("ID.ContentSamples", "ProjectilesByType");
var frames = Get("Main", "projFrames");
var projectiles = Entries("Projectile").Select(row => new {
    row.id, row.key, projectileSamples[row.id].aiStyle, projFrames = frames[row.id]
}).ToArray();
var buffs = Entries("Buff").Select(row => new { row.id, row.key }).ToArray();
// Tile 0 is Dirt. Wall 0 is None and has no texture.
bool[] solid = Get("Main", "tileSolid");
bool[] important = Get("Main", "tileFrameImportant");
var tiles = Entries("Tile", 0).Select(row => new {
    row.id, row.key, solid = solid[row.id], frameImportant = important[row.id]
}).ToArray();

var getTileData = T("ObjectData.TileObjectData").GetMethod("GetTileData", [typeof(int), typeof(int), typeof(int)]);
var tileObjects = TileObjects.Export(
    tiles.Select(t => (t.id, t.key, t.frameImportant)),
    items.Select(i => ((int)i.createTile, (int)i.placeStyle)),
    (id, style, alternate) => getTileData.Invoke(null, [id, style, alternate]),
    (object)Get("DataStructures.TileEntity", "manager"), (bool[])Get("Main", "tileSign"));
var housing = Get("Main", "wallHouse");
var walls = Entries("Wall").Select(row => new { row.id, row.key, housing = housing[row.id] }).ToArray();

// Capture strings before switching languages. LocalizedText instances change in place.
object Names(string culture)
{
    language.SetLanguage(culture);
    if (language.ActiveCulture.Name != culture) throw new InvalidDataException("Missing language " + culture);
    IEnumerable<dynamic> labels = language.FindAll(new Regex(@"^MapObject\."));
    return new {
        map = labels.ToDictionary(label => (string)label.Key, label => (string)label.Value),
        items = items.ToDictionary(i => i.id, i => Call("Lang", "GetItemNameValue", i.id)),
        npcs = npcs.ToDictionary(n => n.id, n => Call("Lang", "GetNPCNameValue", n.id)),
        buffs = buffs.ToDictionary(b => b.id, b => Call("Lang", "GetBuffName", b.id)),
        projectiles = projectiles.ToDictionary(p => p.id, p => Call("Lang", "GetProjectileName", p.id).Value)
    };
}

// Sample the style cases in WorldGen.setBG. Keep shared layers in every style.
var backgrounds = new List<object>();
void Layers(string group, string part, params int[] layers) {
    for (int i = 0; i < layers.Length; ++i)
        if (layers[i] >= 0)
            backgrounds.Add(new { group, use = $"{part} {i + 1}", key = $"Images/Background_{layers[i]}" });
}
void Styles(int id, string name, string field, params int[] styles) {
    foreach (int style in styles) {
        Call("WorldGen", "setBG", id, style);
        string group = $"{name} {style}";
        if (id == 6) {
            var desert = Get("Main", "desertBackgroundSet");
            Layers(group, "Layer", (int[])desert.Pure.Backgrounds);
            Layers(group, "Corruption", (int[])desert.Corrupt.Backgrounds);
            Layers(group, "Crimson", (int[])desert.Crimson.Backgrounds);
            Layers(group, "Hallow", (int[])desert.Hallow.Backgrounds);
        } else if (id == 7) {
            Layers(group, "Layer", (int)Get("Main", field));
        } else {
            if (id == 0) Layers(group, "Mountain", (int[])Get("Main", "treeMntBGSet1"));
            if (id == 3) Layers(group, "Mountain", (int[])Get("Main", "snowMntBG"));
            Layers(group, id == 0 ? "Trees" : "Layer", (int[])Get("Main", field));
        }
    }
}
Styles(0, "Forest", "treeBGSet1", 0,1,2,3,31,4,5,51,6,7,71,72,73,8,9,10,11,12,13);
Styles(1, "Corruption", "corruptBG", 0,1,2,3,4,51,52);
Styles(2, "Jungle", "jungleBG", 0,1,2,3,4,5,6);
Styles(3, "Snow", "snowBG", 0,1,2,21,22,3,31,32,4,41,42,5,6,7,8);
Styles(4, "Hallow", "hallowBG", 0,1,2,3,4,5);
Styles(5, "Crimson", "crimsonBG", 0,1,2,3,4,5,6);
Styles(6, "Desert", "", 0,1,2,3,4,51,52,53);
Styles(7, "Ocean", "oceanBG", 0,1,2,3,4,5,6,7);
Styles(8, "Mushroom", "mushroomBG", 0,1,2,3,4);

// Track frames are route IDs. Read the same arrays that FrameTrack uses.
Call("Minecart", "Initialize");
object TrackField(string name) =>
    T("Minecart").GetField(name, BindingFlags.NonPublic | BindingFlags.Static).GetValue(null);
var trackTypes = (int[])TrackField("_trackType");
var trackLeft = (int[])TrackField("_leftSideConnection");
var trackRight = (int[])TrackField("_rightSideConnection");
var boostLeft = (bool[])TrackField("_boostLeft");
var heights = (int[][])TrackField("_tileHeight");
string[] connections = ["None", "Top", "Middle", "Bottom"];
string[] types = ["Normal", "Pressure", "Booster"];
string[] ends = ["", "Bumper", "Bouncy", "Ramp", "Open"];
var tracks = trackTypes.Select((kind, frame) => new {
    frame, type = types[kind],
    left = connections[trackLeft[frame] + 1],
    right = connections[trackRight[frame] + 1],
    end = ends[-heights[frame].FirstOrDefault(h => h < 0)],
    boost = kind == 2 ? (boostLeft[frame] ? "Left" : "Right") : ""
});

// DrawTile_MinecartTrack also uses four decorations after the route IDs.
var sourceRect = T("Minecart").GetMethod("GetSourceRect");
var trackRects = Enumerable.Range(0, ((Array)TrackField("_texturePosition")).Length).Select(frame => {
    dynamic rect = sourceRect.Invoke(null, [frame, 0]);
    return new int[] { rect.X, rect.Y, rect.Width, rect.Height };
});

var data = new {
    backgrounds, tracks, trackRects,
    game = Get("Main", "versionNumber"), items, npcs, projectiles, tiles, walls, buffs, music, tileObjects,
    soundTypes, soundStyles, mounts = Mounts.Export(T), terrainFrames = TerrainFrames.Export(T, tileObjects),
    en = Names("en-US"), zh = Names("zh-Hans")
};
File.WriteAllBytes(args[1], JsonSerializer.SerializeToUtf8Bytes(data));
