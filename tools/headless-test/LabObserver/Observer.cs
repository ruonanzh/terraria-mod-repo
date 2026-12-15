using System;
using System.IO;
using System.Linq;
using System.Text.Json;
using Terraria;
using Terraria.ID;
using Terraria.ModLoader;

namespace LabObserver;
public sealed class LabObserver : Mod {}
public sealed class ObserveSystem : ModSystem {
    public override void PostSetupRecipes() {
        string id = Environment.GetEnvironmentVariable("TERRA_PROBE_RUN");
        if (string.IsNullOrEmpty(id) || !Main.dedServ) return;
        try {
            string expected = Environment.GetEnvironmentVariable("TERRA_PROBE_ROOT");
            string actual = Path.GetFullPath(Terraria.Program.SavePath);
            string modPath = Path.GetFullPath(Terraria.ModLoader.ModLoader.ModPath);
            if (!string.Equals(actual, expected, StringComparison.OrdinalIgnoreCase) ||
                !string.Equals(modPath,Path.Combine(expected,"Mods"),StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Isolation mismatch: "+actual+" / "+modPath);
            var recipes=Main.recipe.Take(Recipe.numRecipes).ToArray();
            var hits=recipes.Where(r=>r.Mod?.Name==Environment.GetEnvironmentVariable("TERRA_TARGET")).Select(r=>new {
                owner=r.Mod.Name,active=!r.Disabled,product=r.createItem.type,quantity=r.createItem.stack,
                ingredients=r.requiredItem.Select(i=>new {type=i.type,count=i.stack}).ToArray(),
                groups=r.acceptedGroups.ToArray(),tiles=r.requiredTile.ToArray(),conditions=r.Conditions.Count
            }).ToArray();
            var payload=new {run=id,dedicated=Main.dedServ,save=actual,mods=modPath,
                loaded=Terraria.ModLoader.ModLoader.Mods.Select(m=>m.Name).OrderBy(x=>x).ToArray(),
                dirt=(int)ItemID.DirtBlock,clay=(int)ItemID.ClayBlock,
                vanilla=recipes.Count(r=>r.Mod==null),all=Recipe.numRecipes,
                vanillaClay=recipes.Count(r=>r.Mod==null && r.createItem.type==ItemID.ClayBlock),
                hits=hits};
            var json=JsonSerializer.Serialize(payload);
            File.WriteAllText(Path.Combine(expected,"observed.json"),json);
            Console.WriteLine("OBSERVED "+json);
            Console.Out.Flush();
            Environment.Exit(0);
        } catch (Exception ex) {
            Console.WriteLine("PROBE_ERROR "+ex);
            Console.Out.Flush();
            Environment.Exit(42);
        }
    }
}
