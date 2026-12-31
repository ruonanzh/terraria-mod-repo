using System.Reflection;

// Run in GameTables' dedServ process. Supply named, unloaded assets so that
// Mount.Initialize sets the same fields as a client without a GraphicsDevice.
internal static class Mounts
{
    public static object Export(Func<string, Type> type)
    {
        var textures = type("GameContent.TextureAssets");
        var asset = textures.GetField("BunnyMount").FieldType;
        var constructor = asset.GetConstructor(BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public,
            null, [typeof(string)], null);
        object Texture(string name) => constructor.Invoke(["Images/" + name]);
        void Fill(string name, Func<int, string> key)
        {
            var values = (Array)textures.GetField(name).GetValue(null);
            for (int i = 0; i < values.Length; i++) values.SetValue(Texture(key(i)), i);
        }

        // AssetInitializer.LoadTextures also calls Main.instance and rendering services.
        // Only bind the mount-specific texture names from its 1.4.6.2 registry here.
        Fill("Extra", i => "Extra_" + i);
        Fill("GlowMask", i => "Glow_" + i);
        // GetTileDrawData also reads the tile itself for the rainbow boulder.
        Fill("Tile", i => "Tiles_" + i);
        Fill("RudolphMount", i => "Rudolph_" + i);
        void Bind(string field, params string[] keys)
        {
            if (keys.Length == 1)
                textures.GetField(field + "Mount").SetValue(null, Texture("Mount_" + keys[0]));
            else
                Fill(field + "Mount", i => "Mount_" + keys[i]);
        }
        foreach (var key in new[] { "Bunny", "Pigron", "Slime", "Minecart", "Turtle", "Unicorn", "Basilisk", "MinecartWood" })
            Bind(key, key);
        Bind("DesertMinecart", "MinecartDesert");
        Bind("FishMinecart", "MinecartMineCarp");
        Bind("Bee", "Bee", "BeeWings");
        Bind("Ufo", "UFO", "UFOGlow");
        Bind("MinecartMech", "MinecartMech", "MinecartMechGlow");
        Bind("CuteFishron", "CuteFishron1", "CuteFishron2");
        Bind("Scutlix", "Scutlix", "ScutlixEyes", "ScutlixEyeGlow");
        Bind("Drill", "DrillRing", "DrillSeat", "DrillDiode", "Glow_DrillRing", "Glow_DrillSeat", "Glow_DrillDiode");

        var mount = type("Mount");
        mount.GetMethod("Initialize").Invoke(null, null);
        var mounts = (Array)mount.GetField("mounts", BindingFlags.Static | BindingFlags.NonPublic).GetValue(null);
        var ids = type("ID.MountID").GetFields().Where(f => f.IsLiteral && f.FieldType == typeof(int))
            .ToDictionary(f => (int)f.GetRawConstantValue(), f => f.Name);
        var hidden = (bool[])type("ID.MountID+Sets").GetField("PlayerIsHidden").GetValue(null);
        string Key(object texture) => (string)asset.GetProperty("Name").GetValue(texture);
        return mounts.Cast<dynamic>().Select((m, id) => new {
            id, key = ids[id],
            backTexture = Key(m.backTexture), backTextureExtra = Key(m.backTextureExtra),
            frontTexture = Key(m.frontTexture), frontTextureExtra = Key(m.frontTextureExtra),
            backTextureGlow = Key(m.backTextureGlow), backTextureExtraGlow = Key(m.backTextureExtraGlow),
            frontTextureGlow = Key(m.frontTextureGlow), frontTextureExtraGlow = Key(m.frontTextureExtraGlow),
            m.heightBoost, m.xOffset, m.yOffset, m.bodyFrame, m.totalFrames,
            playerYOffsets = string.Join(",", (int[])m.playerYOffsets), playerHidden = hidden[id],
            m.standingFrameStart, m.standingFrameCount, m.standingFrameDelay,
            m.runningFrameStart, m.runningFrameCount, m.runningFrameDelay,
            m.inAirFrameStart, m.inAirFrameCount, m.inAirFrameDelay,
            m.flyingFrameStart, m.flyingFrameCount, m.flyingFrameDelay,
            m.idleFrameStart, m.idleFrameCount, m.idleFrameDelay,
            m.swimFrameStart, m.swimFrameCount, m.swimFrameDelay
        }).ToArray();
    }
}
