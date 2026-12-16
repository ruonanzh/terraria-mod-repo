using System.Collections.Generic;
using Microsoft.Xna.Framework;
using Terraria;
using Terraria.Enums;
using Terraria.ID;
using Terraria.Localization;
using Terraria.ModLoader;
using Terraria.ObjectData;
using Terraria.UI;

namespace Coast;
public sealed class Coast : Mod {
    internal const int Cost = 7;
    public override object Call(params object[] args) => Checklist.Ready((Player)args[0]);
}

[AutoloadEquip(EquipType.Body)]
public sealed class Keepsake : ModItem {
    public override void SetDefaults() {
        Item.width = Item.height = 20;
        Item.vanity = true;
        Item.value = 25;
    }
    public override void AddRecipes() {
        CreateRecipe().AddIngredient(ItemID.DirtBlock, Coast.Cost).AddTile(TileID.WorkBenches).Register();
        Recipe.Create(ItemID.Torch).AddIngredient(ItemID.DirtBlock, Coast.Cost).AddTile(TileID.WorkBenches).Register();
    }
}

public sealed class Checklist : ModSystem {
    internal static bool Ready(Player p) => p.CountItem(ItemID.DirtBlock, Coast.Cost) >= Coast.Cost;
    public override void ModifyInterfaceLayers(List<GameInterfaceLayer> layers) {
        int i = layers.FindIndex(l => l.Name == "Vanilla: Mouse Text");
        if (i < 0) return;
        layers.Insert(i, new LegacyGameInterfaceLayer("Coast: Checklist", () => {
            var p = Main.LocalPlayer;
            Utils.DrawBorderString(Main.spriteBatch, Lang.GetItemNameValue(ItemID.DirtBlock) + " " +
                p.CountItem(ItemID.DirtBlock, Coast.Cost) + "/" + Coast.Cost,
                new Vector2(20, 110), Ready(p) ? Color.Gold : Color.White);
            return true;
        }, InterfaceScaleType.UI));
    }
}
public sealed class ClayLimit : GlobalItem {
    public override bool AppliesToEntity(Item entity, bool lateInstantiation) => entity.type == ItemID.ClayBlock;
    public override void SetDefaults(Item entity) => entity.maxStack = 10;
}
public sealed class Trader : GlobalNPC {
    public override void ModifyShop(NPCShop shop) {
        if (shop.NpcType == NPCID.Merchant && shop.Name == "Shop")
            shop.Add<Keepsake>(Condition.TimeDay);
    }
    public override void GetChat(NPC npc, ref string chat) {
        if (npc.type == NPCID.Merchant) chat = Language.GetTextValue("Mods.Coast.Greeting", Coast.Cost);
    }
}
public sealed class SeaBrick : ModTile {
    public override void SetStaticDefaults() {
        Main.tileSolid[Type] = true;
        Main.tileBlockLight[Type] = true;
        AddMapEntry(Color.Teal);
    }
}
public sealed class SeaBench : ModTile {
    public override void SetStaticDefaults() {
        Main.tileFrameImportant[Type] = true;
        TileObjectData.newTile.CopyFrom(TileObjectData.Style2x2);
        TileObjectData.newTile.StyleHorizontal = true;
        TileObjectData.newTile.Direction = TileObjectDirection.PlaceLeft;
        TileObjectData.newTile.StyleMultiplier = 2;
        TileObjectData.newAlternate.CopyFrom(TileObjectData.newTile);
        TileObjectData.newAlternate.Direction = TileObjectDirection.PlaceRight;
        TileObjectData.addAlternate(1);
        TileObjectData.addTile(Type);
        AddMapEntry(Color.Gold);
    }
}
public sealed class Brick : ModItem {
    public override void SetDefaults() => Item.DefaultToPlaceableTile(ModContent.TileType<SeaBrick>());
}
public sealed class Bench : ModItem {
    public override void SetDefaults() => Item.DefaultToPlaceableTile(ModContent.TileType<SeaBench>());
}
