using System;
using System.IO;
using System.Linq;
using System.Text.Json;
using Terraria;
using Terraria.ID;
using Terraria.ModLoader;

namespace LabCraft;
public sealed class LabCraft : Mod { }

public sealed class CraftSystem : ModSystem {
    public override void PostSetupRecipes() {
        string run = Environment.GetEnvironmentVariable("TERRA_PROBE_RUN");
        string root = Environment.GetEnvironmentVariable("TERRA_PROBE_ROOT");
        if (!Main.dedServ || string.IsNullOrEmpty(run) || Program.SavePath != root ||
            Terraria.ModLoader.ModLoader.ModPath != Path.Combine(root, "Mods")) return;
        try {
            var cases = new[] { 6, 7, 8 }.Select(Attempt).ToArray();
            var loaded = Terraria.ModLoader.ModLoader.Mods.Select(m => m.Name).ToArray();
            File.WriteAllText(Path.Combine(root, "craft.json"), JsonSerializer.Serialize(new { run, loaded, cases }));
            Environment.Exit(0);
        } catch(Exception e) {
            Console.Error.WriteLine(e);
            Environment.Exit(42);
        }
    }

    static object Attempt(int input) {
        var player = new Player();
        Main.player[Main.myPlayer] = player;
        player.whoAmI = Main.myPlayer;
        Main.mouseItem = new Item();
        player.inventory[0] = new Item(ItemID.DirtBlock, input);
        int Total(int type) => player.inventory.Append(Main.mouseItem).Where(i => i.type == type).Sum(i => i.stack);
        int[] Counts() => new[] { Total(ItemID.DirtBlock), Total(ItemID.ClayBlock) };
        var before = Counts();
        Recipe.FindRecipes();
        var matches = Main.availableRecipe.Take(Main.numAvailableRecipes).Select(i => Main.recipe[i])
            .Where(r => r.Mod?.Name == Environment.GetEnvironmentVariable("TERRA_CRAFT_TARGET") && r.Mod != null && r.createItem.type == ItemID.ClayBlock).ToArray();
        if (matches.Length == 1) Main.CraftItem(matches[0]);
        return new { input, available = matches.Length, before, after = Counts() };
    }
}
