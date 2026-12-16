using System;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Reflection;
using System.Collections.Generic;
using Terraria;
using Terraria.ID;
using Terraria.IO;
using Terraria.UI;
using Terraria.ModLoader;
using Terraria.Localization;

namespace LabChecks;
public sealed class LabChecks : Mod { }

public sealed class Checks : ModSystem {
    static string Root => Environment.GetEnvironmentVariable("LAB_SAVE");
    static string Phase => Environment.GetEnvironmentVariable("LAB_PHASE");
    static void Require(bool condition, string message) {
        if (!condition) throw new Exception(message);
    }

    // Exercise the loader's own preflight on an inactive test package. Starting
    // a server with an invalid load set would enter interactive error recovery.
    static string[] Dependencies() {
        var organizer = typeof(Mod).Assembly.GetType("Terraria.ModLoader.Core.ModOrganizer",true);
        MethodInfo Method(string name) => organizer.GetMethod(name,BindingFlags.NonPublic|BindingFlags.Static);
        var mods = (Array)Method("FindMods").Invoke(null,new object[]{false});
        string Name(object m) => (string)m.GetType().GetProperty("Name").GetValue(m);
        var beacon = mods.Cast<object>().Single(m=>Name(m)=="Beacon");
        var alone = Array.CreateInstance(mods.GetType().GetElementType(),1);
        alone.SetValue(beacon,0);
        string Rejection(string name,params object[] args) {
            try { Method(name).Invoke(null,args); }
            catch(TargetInvocationException e) when(e.InnerException.GetType().Name=="ModSortingException") {
                Require(e.InnerException.Message.Contains("Coast"),"Wrong dependency");
                return e.InnerException.Message;
            }
            throw new Exception("Expected rejection from "+name);
        }
        Method("EnsureDependenciesExist").Invoke(null,new object[]{mods,false});
        return new[]{Rejection("EnsureDependenciesExist",alone,false), Rejection("EnsureTargetVersionsMet",(object)mods)};
    }

    // Only the initial vanilla pass creates the chest. Each later pass must
    // load it intact before touching the separate tile test area.
    static object ReadChest() {
        const int x = 350, y = 100;
        Require(Main.worldName == "LabWorld" && Main.worldID != 0, "Expected A3 LabWorld");
        WorldGen.gen = false;
        Main.gameMenu = false;
        int index = Chest.FindChest(x,y-1);
        if (Phase == "weak-absent") {
            Require(index < 0, "Expected unmodified A3 world");
            for (int i=x; i<x+2; i++) {
                for (int j=y-1; j<=y+1; j++)
                    Require(!Main.tile[i,j].HasTile, "Chest site occupied");
                WorldGen.PlaceTile(i,y+1,TileID.Stone,true,true);
            }
            index = WorldGen.PlaceChest(x,y);
            Require(index >= 0, "Chest placement");
            Main.chest[index].item[0] = new Item(ItemID.ClayBlock,12);
            Main.chest[index].item[1] = new Item(ItemID.DirtBlock,31);
            Main.chest[index].item[2] = new Item(ItemID.ClayBlock,10);
            Main.chest[index].item[3] = new Item(ItemID.ClayBlock,2);
        }
        Require(index >= 0 && Main.tile[x,y-1].HasTile && Main.tile[x,y-1].TileType == TileID.Containers, "Missing chest");
        var chest = Main.chest[index];
        var clay = chest.item[0];
        var dirt = chest.item[1];
        Require(clay.type == ItemID.ClayBlock && dirt.type == ItemID.DirtBlock, "Missing chest contents");
        string previous = chest.name;
        chest.name = Phase;
        Require(chest.item[2].type == ItemID.ClayBlock && chest.item[3].type == ItemID.ClayBlock, "Missing split stack");
        int[] split = {chest.item[2].stack,chest.item[3].stack};
        int total = chest.item.Where(i => i?.type == ItemID.ClayBlock).Sum(i => i.stack);
        return new {world=Main.worldID, previous, clay=clay.stack, split, total, dirt=dirt.stack, limit=clay.maxStack};
    }

    public override void PostWorldLoad() {
        try {
            Require(Main.dedServ && Program.SavePath == Root && !string.IsNullOrEmpty(Root) &&
                Terraria.ModLoader.ModLoader.ModPath == Path.Combine(Root, "Mods") &&
                Main.worldPathName == Path.Combine(Root, "Worlds", "LabWorld.wld"), "Isolation");
            var chest = ReadChest();
            var loaded = Terraria.ModLoader.ModLoader.Mods.Select(m => m.Name).ToArray();
            var vanilla = Craft(1, false, true);
            var clay = new Item(ItemID.ClayBlock, 9);
            var extra = new Item(ItemID.ClayBlock, 3);
            ItemLoader.TryStackItems(clay, extra, out _);
            var stack = new[] { clay.maxStack, clay.stack, extra.stack, new Item(ItemID.DirtBlock).maxStack };
            object data = null;
            var rejected = Phase=="preflight" ? Dependencies() : null;
            if (Terraria.ModLoader.ModLoader.TryGetMod("Coast", out var coast)) {
                int cost = int.Parse(Environment.GetEnvironmentVariable("LAB_COST"));
                int id = coast.Find<ModItem>("Keepsake").Type;
                var craft = new[] { Craft(cost-1,true), Craft(cost,false), Craft(cost,true), Craft(cost+1,true) };
                var gift = Craft(cost,true,false,id);
                var pixels = Terraria.ModLoader.IO.ImageIO.ReadRaw(new MemoryStream(coast.GetFileBytes("Keepsake_Body.rawimg")), out int width, out int height);
                int slot = new Item(id).bodySlot;
                Require(width == 360 && height == 224 && slot > 0, "Wearable");
                var body = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(pixels)).ToLowerInvariant();
                var p = Main.LocalPlayer;
                bool Ready() => (bool)coast.Call(p);
                var hud = new List<bool> { Ready() };
                p.inventory[0] = new Item(ItemID.DirtBlock,cost);
                hud.Add(Ready());
                p.inventory[0].TurnToAir();
                hud.Add(Ready());
                var names = new List<string>();
                var chat = new List<string>();
                var merchant = new NPC();
                merchant.SetDefaults(NPCID.Merchant);
                var other = new NPC();
                other.SetDefaults(NPCID.ArmsDealer);
                foreach (string language in new[] {"en-US","zh-Hans","en-US"}) {
                    LanguageManager.Instance.SetLanguage(language);
                    string greeting = "control", control = "control";
                    NPCLoader.GetChat(merchant, ref greeting);
                    NPCLoader.GetChat(other, ref control);
                    Require(control == "control" && !Language.Exists("Mods.Coast.Missing"), "Chat control");
                    chat.Add(greeting);
                    names.Add(Lang.GetItemNameValue(id));
                }
                var shop = new List<int>(); var purchases = new List<long[]>();
                foreach (bool day in new[] {false,true,false,true}) {
                    Main.dayTime = day;
                    Item[] Sale(NPC npc) {
                        Require(NPCShopDatabase.TryGetNPCShop(NPCShopDatabase.GetShopName(npc.type), out var store), "Shop missing");
                        var items = new List<Item>();
                        store.FillShop(items,npc);
                        return items.Where(i=>i.type==id).ToArray();
                    }
                    var goods = Sale(merchant);
                    shop.Add(goods.Length);
                    Require(Sale(other).Length==0,"Unrelated shop changed");
                    if (!day) continue;
                    p.inventory[0] = new Item(ItemID.CopperCoin,50);
                    Main.mouseItem = new Item();
                    Main.mouseLeft = true;
                    Main.stackSplit = 0;
                    Main.npc[0] = merchant;
                    p.SetTalkNPC(0); p.GetItemExpectedPrice(goods[0],out _,out var price);
                    typeof(ItemSlot).GetMethod("HandleShopSlot",BindingFlags.NonPublic|BindingFlags.Static)
                        .Invoke(null,new object[]{goods,0,false,true});
                    purchases.Add(new long[]{50, price, p.CountItem(ItemID.CopperCoin), Main.mouseItem.stack});
                    Require(price>0 && p.CountItem(ItemID.CopperCoin)==50-price && Main.mouseItem.type==id && Main.mouseItem.stack==1,
                        $"Purchase {p.CountItem(ItemID.CopperCoin)} {Main.mouseItem.type} {Main.mouseItem.stack}");
                }
                var (frames,drops,edges) = Terrain(coast);
                data = new {cost,body,slot,craft,vanilla,gift,stack,hud,names,chat,shop,purchases,frames,drops,edges};
            }
            if (Phase != "restored") WorldFile.SaveWorld(false);
            File.WriteAllText(Path.Combine(Root,"checks.json"),JsonSerializer.Serialize(new {loaded,vanilla,stack,data,rejected,chest}));
            Environment.Exit(0);
        } catch(Exception e) {
            Console.Error.WriteLine(e);
            Environment.Exit(42);
        }
    }

    static int[] Craft(int input,bool station,bool vanilla=false,int product=ItemID.Torch) {
        var player = new Player();
        Main.player[Main.myPlayer] = player;
        player.whoAmI = Main.myPlayer;
        Main.mouseItem = new Item();
        int material = vanilla ? ItemID.Wood : ItemID.DirtBlock;
        player.inventory[0] = new Item(material,input);
        if (vanilla) player.inventory[1] = new Item(ItemID.Gel);
        player.adjTile[TileID.WorkBenches] = station;
        Recipe.FindRecipes();
        var hits = Main.availableRecipe.Take(Main.numAvailableRecipes).Select(i=>Main.recipe[i])
            .Where(r=>r.Mod?.Name==(vanilla?null:"Coast") && r.createItem.type==product).ToArray();
        if (hits.Length==1) Main.CraftItem(hits[0]);
        int Total(int t) => player.inventory.Append(Main.mouseItem).Where(i=>i.type==t).Sum(i=>i.stack);
        Require(!vanilla || Total(ItemID.Gel)==0,"Gel not consumed");
        return new[] {hits.Length,Total(material),Total(product)};
    }

    static (int[],int[],int[]) Terrain(Mod coast) {
        const int x=300,y=100;
        int brick=coast.Find<ModTile>("SeaBrick").Type, bench=coast.Find<ModTile>("SeaBench").Type;
        int blockItem=coast.Find<ModItem>("Brick").Type, benchItem=coast.Find<ModItem>("Bench").Type;
        Require(new Item(blockItem).createTile==brick && new Item(benchItem).createTile==bench,"Placement target");
        WorldGen.gen=false;
        Main.gameMenu=false;
        int Edge() => Main.tile[x,y].TileFrameX;
        var edges = new List<int>();
        if (Phase!="cold") {
            for(int i=x-5;i<x+14;i++) for(int j=y-6;j<y+5;j++) Main.tile[i,j].ClearEverything();
            Require(!WorldGen.PlaceObject(x,y-1,bench,true),"Unsupported");
            WorldGen.PlaceTile(x,y,brick,true,true);
            WorldGen.SquareTileFrame(x,y);
            edges.Add(Edge());
            WorldGen.PlaceTile(x+1,y,brick,true,true);
            WorldGen.SquareTileFrame(x,y);
            edges.Add(Edge());
            Require(!WorldGen.PlaceObject(x+1,y-1,bench,true),"Missing one anchor");
            for(int i=x+4;i<x+6;i++) WorldGen.PlaceTile(i,y,brick,true,true);
            Require(WorldGen.PlaceObject(x,y-1,bench,true,direction:-1),"Left");
            Require(WorldGen.PlaceObject(x+4,y-1,bench,true,direction:1),"Right");
        }
        var frames = new List<int>();
        foreach(int i in new[]{x,x+1,x+4,x+5}) {
            Require(Main.tile[i,y].HasTile && Main.tile[i,y].TileType==brick,"Brick missing");
            for(int j=y-2;j<y;j++) {
                var tile=Main.tile[i,j];
                Require(tile.HasTile && tile.TileType==bench && tile.TileFrameY==(j-y+2)*18,"Bench cell");
                if(j==y-2) frames.Add(tile.TileFrameX);
            }
        }
        if (Phase=="fresh") {

            return (frames.ToArray(),Array.Empty<int>(),edges.ToArray());
        }
        int Count(int type)=>Main.item.Where(i=>i.active && i.type==type).Sum(i=>i.stack);
        int a=Count(blockItem), b=Count(benchItem);
        foreach(int i in new[]{x,x+4}) {
            WorldGen.KillTile(i,y-1);
            WorldGen.SquareTileFrame(i,y-1);
            WorldGen.KillTile(i,y);
            for(int j=y-2;j<y;j++) Require(!Main.tile[i,j].HasTile && !Main.tile[i+1,j].HasTile,"Leftover cell");
        }
        return (frames.ToArray(),new[]{Count(blockItem)-a,Count(benchItem)-b},edges.ToArray());
    }
}
