using System;
using TerrariaModder.Core;
using TerrariaModder.Core.Assets;

public sealed class MintBlade : ModBase, IModLifecycle
{
    private const string Key = "blade";

    public override void Initialize(ModContext context)
    {
        string fullId = Id + ":" + Key;
        if (!context.RegisterItem(Key, new ItemDefinition
        {
            DisplayName = "Mint Blade", Texture = "assets/MintBlade.png",
            Tooltip = new[] { "Forged from seven Dirt Blocks." },
            Damage = 17, KnockBack = 4f, Melee = true,
            UseStyle = 1, UseTime = 20, UseAnimation = 20,
            Width = 32, Height = 32, MaxStack = 1
        }))
            throw new InvalidOperationException("Failed to register " + fullId);

        context.RegisterRecipe(new RecipeDefinition
        {
            Result = fullId, ResultStack = 1,
            Ingredients = { { "2", 7 } }
        });
        context.Logger.Info("Registered " + fullId + ", queued recipe 7 Dirt Block -> 1 Mint Blade by hand");
    }

    public void OnContentReady(ModContext context)
    {
        context.Logger.Info(Id + ":" + Key + " runtimeType=" + context.GetItemType(Id, Key));
    }

    public void OnWorldLoad() { }
    public void OnWorldUnload() { }
    public override void Unload() { }
}
