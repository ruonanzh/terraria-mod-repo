using Terraria;
using Terraria.ID;
using Terraria.ModLoader;

namespace EarthToClay;

public sealed class EarthToClay : Mod { }

public sealed class ClayRecipes : ModSystem
{
    public override void AddRecipes()
    {
        Recipe.Create(ItemID.ClayBlock, 1)
            .AddIngredient(ItemID.DirtBlock, 7)
            .Register();
    }
}
