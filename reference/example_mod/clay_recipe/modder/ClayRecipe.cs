using TerrariaModder.Core;
using TerrariaModder.Core.Assets;

public sealed class ClayRecipe : ModBase
{
    public override void Initialize(ModContext context)
    {
        context.RegisterRecipe(new RecipeDefinition
        {
            Result = "133", ResultStack = 1,
            Ingredients = { { "2", 7 } }
        });
        context.Logger.Info("Queued recipe 7 Dirt Blocks -> 1 Clay Block by hand");
    }

    public override void Unload() { }
}
