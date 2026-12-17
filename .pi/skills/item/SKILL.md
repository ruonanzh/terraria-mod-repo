---
name: item
description: Create or modify Terraria items with tModLoader. Covers materials, food, potions, weapons, armor, accessories, tools, ammunition, furniture and other usable items.
---

# Items

Use `ModItem` to create a new item.
Use `GlobalItem` to change an existing item.

Follow [item art](../2d-item/SKILL.md) for textures and animation registration.
Follow [recipes](../recipe/SKILL.md) for crafting.

The C# examples below use `Terraria`, `Terraria.ID` and `Terraria.ModLoader`.

## Find an existing item

Search [items.tsv](../../../docs/game-data/items.tsv) by name, internal key or item ID.

For a new item, find a similar vanilla item as a reference.
Compare its damage, use time, rarity, value and other relevant properties.

For example, when creating a stronger speed potion, look up the vanilla Swiftness Potion.

```sh
rg -w 'SwiftnessPotion' docs/game-data/items.tsv
```

Use the [game data index](../../../docs/game-data/INDEX.md) for equipment, food, buffs, projectiles and tiles.

When an item's behavior depends on game code, use `inspect_game_api` or `inspect_game_code` with `source=tml`.

## Create a new item

Create a class that inherits from `ModItem`.

For example, create a stackable Blue Crystal that uses the vanilla Crystal Shard texture.

```csharp
using Terraria;
using Terraria.ID;
using Terraria.ModLoader;

namespace MyMod.Items;

public sealed class BlueCrystal : ModItem
{
    public override string Texture =>
        $"Terraria/Images/Item_{ItemID.CrystalShard}";

    public override void SetDefaults()
    {
        Item.width = 20;
        Item.height = 20;
        Item.maxStack = Item.CommonMaxStack;
        Item.value = Item.sellPrice(silver: 10);
        Item.rare = ItemRarityID.Blue;
    }
}
```

Use `SetStaticDefaults()` for shared properties such as animation registration and item sets.
Use `SetDefaults()` for the item's default properties.

### Reuse an existing item's properties

Use `Item.CloneDefaults()` when the new item behaves like an existing item.
Apply the requested changes after cloning.

For example, create a stronger version of the Wooden Sword.

```csharp
public override void SetDefaults()
{
    Item.CloneDefaults(ItemID.WoodenSword);
    Item.damage = 25;
    Item.knockBack = 5f;
}
```

The new item keeps its own identity.
Set its name, texture and recipe separately.

## Modify an existing item

Use `GlobalItem` and limit the change to the intended items with `AppliesToEntity()`.

For example, increase the Copper Broadsword's base damage to 20.

```csharp
public sealed class CopperSwordChanges : GlobalItem
{
    public override bool AppliesToEntity(
        Item entity, bool lateInstantiation)
    {
        return entity.type == ItemID.CopperBroadsword;
    }

    public override void SetDefaults(Item item)
    {
        item.damage = 20;
    }
}
```

When changing a group of items, select them by their relevant properties or item IDs.

Before reducing a stack limit, read the [save precautions](../../../docs/tml.md#lowering-a-stack-limit).

## Common item properties

| Property | Purpose |
| --- | --- |
| `Item.width`, `Item.height` | Physical dimensions in pixels |
| `Item.maxStack` | Maximum items per stack |
| `Item.value` | Base value in copper coins |
| `Item.rare` | Rarity and name color |
| `Item.damage` | Base damage |
| `Item.DamageType` | Damage class |
| `Item.knockBack` | Knockback strength |
| `Item.crit` | Bonus critical strike chance |
| `Item.defense` | Defense |
| `Item.useStyle` | Use animation style |
| `Item.useTime` | Time between uses |
| `Item.useAnimation` | Duration of the use animation |
| `Item.autoReuse` | Repeat use while holding the button |
| `Item.consumable` | Consume an item on use |
| `Item.UseSound` | Sound played on use |
| `Item.mana` | Mana cost |
| `Item.shoot` | Projectile type |
| `Item.shootSpeed` | Projectile speed |
| `Item.buffType` | Buff applied on use |
| `Item.buffTime` | Buff duration |

Time values use ticks. One second is 60 ticks.

Use `Item.sellPrice()` or `Item.buyPrice()` to express prices in coins.

```csharp
Item.value = Item.sellPrice(gold: 1, silver: 50);
```

## Materials

For a collectible material, set the stack limit, rarity and value.

An item used as an ingredient in a registered recipe is normally marked as a material automatically.

For example, a Blood Diamond can use the defaults of a Diamond.

```csharp
public override void SetDefaults()
{
    Item.CloneDefaults(ItemID.Diamond);
    Item.value = Item.sellPrice(gold: 2);
    Item.rare = ItemRarityID.Red;
}
```

## Food

Use `Item.DefaultToFood()` to configure eating behavior, the food buff and its duration.

| Food buff | Effect |
| --- | --- |
| `BuffID.WellFed` | Minor improvements to all stats |
| `BuffID.WellFed2` | Medium improvements to all stats |
| `BuffID.WellFed3` | Major improvements to all stats |

For example, create a steak that grants the strongest food buff for 20 minutes.

```csharp
public override void SetDefaults()
{
    Item.DefaultToFood(34, 24, BuffID.WellFed3, 20 * 60 * 60);
    Item.value = Item.sellPrice(silver: 50);
}
```

Follow [food texture registration](../2d-item/SKILL.md#integrate-item-art-into-tmodloader) for the three food states.

## Potions

### Healing potions

Use `Item.DefaultToHealingPotion()` for a standard healing potion.

For example, restore 100 health per use.

```csharp
public override void SetDefaults()
{
    Item.DefaultToHealingPotion(20, 30, 100);
}
```

### Buff potions

Search [buffs.tsv](../../../docs/game-data/buffs.tsv) for an existing buff.

For example, create a Swiftness Potion that lasts 15 minutes.

```csharp
public override void SetDefaults()
{
    Item.CloneDefaults(ItemID.SwiftnessPotion);
    Item.buffType = BuffID.Swiftness;
    Item.buffTime = 15 * 60 * 60;
}
```

### Custom buffs

Use `ModBuff` when the player requests an effect that existing buffs do not provide.

For example, increase movement speed by 40 percent.

```csharp
public sealed class Accelerated : ModBuff
{
    public override void Update(Player player, ref int buffIndex)
    {
        player.moveSpeed += 0.40f;
    }
}
```

Assign the custom buff to the potion in `SetDefaults()`.

```csharp
Item.buffType = ModContent.BuffType<Accelerated>();
Item.buffTime = 8 * 60 * 60;
```

A custom buff also needs a buff icon and localized text.

## Weapons

Choose a damage class that matches the weapon.

| Weapon | Damage class |
| --- | --- |
| Sword, spear, boomerang | `DamageClass.Melee` |
| Bow, gun | `DamageClass.Ranged` |
| Magic staff, spell book | `DamageClass.Magic` |
| Minion staff | `DamageClass.Summon` |

### Melee weapons

For a simple swinging sword, set the damage, attack speed and swing style.

```csharp
public override void SetDefaults()
{
    Item.width = 32;
    Item.height = 32;
    Item.damage = 35;
    Item.DamageType = DamageClass.Melee;
    Item.knockBack = 6f;
    Item.useStyle = ItemUseStyleID.Swing;
    Item.useTime = 20;
    Item.useAnimation = 20;
    Item.UseSound = SoundID.Item1;
    Item.autoReuse = true;
}
```

Use `OnHitNPC()` for special effects when the weapon directly hits an enemy.

### Ranged weapons

Use `Item.DefaultToBow()` for bows and `Item.DefaultToRangedWeapon()` for other ranged weapons.

For example, create a bow with 25 base damage and automatic reuse.

```csharp
public override void SetDefaults()
{
    Item.DefaultToBow(24, 10f, true);
    Item.SetWeaponValues(25, 3f);
}
```

The bow uses arrows as ammunition.

### Magic weapons

Use `Item.DefaultToMagicWeapon()` and set the mana cost.

For example, fire a vanilla Diamond Bolt.

```csharp
public override void SetDefaults()
{
    Item.DefaultToMagicWeapon(ProjectileID.DiamondBolt, 24, 12f, true);
    Item.SetWeaponValues(40, 4f);
    Item.mana = 8;
    Item.width = 32;
    Item.height = 32;
    Item.UseSound = SoundID.Item20;
}
```

### Summon weapons

A minion summoning weapon typically uses three components.

| Component | Responsibility |
| --- | --- |
| `ModItem` | Summon the minion |
| `ModProjectile` | Control movement, targeting and attacks |
| `ModBuff` | Maintain the active summon |

Find a similar vanilla summon and check its projectile, buff and minion slot requirements.

### Projectiles

Search [projectiles.tsv](../../../docs/game-data/projectiles.tsv) for existing projectiles.

Use `Item.shoot` for a standard projectile.
Use `ModifyShootStats()` or `Shoot()` to change how the weapon fires.

Create a `ModProjectile` for custom movement, collision or attack behavior.

For artwork, follow [projectile art](../2d-projectile/SKILL.md).

## Armor

Search [equipment.tsv](../../../docs/game-data/equipment.tsv) for similar armor.

Use `AutoloadEquip` to register the equipment slot and worn texture.

| Armor piece | Attribute |
| --- | --- |
| Helmet | `[AutoloadEquip(EquipType.Head)]` |
| Chest armor | `[AutoloadEquip(EquipType.Body)]` |
| Leg armor | `[AutoloadEquip(EquipType.Legs)]` |

For example, create a helmet with 8 defense and a 10 percent melee damage bonus.

```csharp
[AutoloadEquip(EquipType.Head)]
public sealed class CrystalHelmet : ModItem
{
    public override void SetDefaults()
    {
        Item.width = 24;
        Item.height = 24;
        Item.defense = 8;
    }

    public override void UpdateEquip(Player player)
    {
        player.GetDamage(DamageClass.Melee) += 0.10f;
    }
}
```

Use `IsArmorSet()` and `UpdateArmorSet()` for a full set bonus.

Follow [equipment art](../2d-equipment/SKILL.md) for worn textures.

## Accessories

Use `Item.DefaultToAccessory()` and apply the equipped effect in `UpdateAccessory()`.

For example, create a ring that increases all damage by 10 percent.

```csharp
public sealed class PowerRing : ModItem
{
    public override void SetDefaults()
    {
        Item.DefaultToAccessory();
    }

    public override void UpdateAccessory(
        Player player, bool hideVisual)
    {
        player.GetDamage(DamageClass.Generic) += 0.10f;
    }
}
```

## Tools

Use a similar vanilla tool as the starting point.

| Tool | Property |
| --- | --- |
| Pickaxe | `Item.pick` |
| Axe | `Item.axe` |
| Hammer | `Item.hammer` |

The displayed axe power is five times `Item.axe`.

For example, create a pickaxe with 80 percent pickaxe power.

```csharp
public override void SetDefaults()
{
    Item.CloneDefaults(ItemID.IronPickaxe);
    Item.pick = 80;
}
```

## Ammunition

Use `Item.ammo` to identify the ammunition category.
Use `Item.useAmmo` on a weapon to select compatible ammunition.

For example, create an arrow with 12 base damage.

```csharp
public override void SetDefaults()
{
    Item.CloneDefaults(ItemID.WoodenArrow);
    Item.damage = 12;
}
```

## Furniture and placeable items

Use `Item.DefaultToPlaceableTile()` to create an item that places a tile.

For example, place a vanilla Wooden Chair.

```csharp
public override void SetDefaults()
{
    Item.DefaultToPlaceableTile(TileID.Chairs);
}
```

Use `Item.DefaultToPlaceableWall()` for background walls.

For custom furniture, use `ModItem` for the inventory item and `ModTile` for the placed furniture.

Configure the furniture's size, placement, interaction and drops in `ModTile`.

Follow [tile and furniture art](../2d-tile/SKILL.md) for the texture layout.

## Other usable items

Use `UseItem()` for a custom action when the player uses an item.

For example, create a reusable item that grants Ironskin for 30 seconds.

```csharp
public override void SetDefaults()
{
    Item.width = 20;
    Item.height = 20;
    Item.useStyle = ItemUseStyleID.HoldUp;
    Item.useTime = 30;
    Item.useAnimation = 30;
    Item.UseSound = SoundID.Item4;
    Item.consumable = false;
}

public override bool? UseItem(Player player)
{
    player.AddBuff(BuffID.Ironskin, 30 * 60);
    return true;
}
```

## Item behavior

Choose the hook that matches when the effect should occur.

| Hook | When to use it |
| --- | --- |
| `CanUseItem()` | Restrict when an item can be used |
| `UseItem()` | Perform an action on use |
| `OnConsumeItem()` | Apply an effect when an item is consumed |
| `HoldItem()` | Apply an effect while holding the item |
| `UpdateInventory()` | Apply an effect while carrying the item |
| `UpdateAccessory()` | Apply an equipped accessory effect |
| `UpdateEquip()` | Apply an armor or equipment effect |
| `UpdateArmorSet()` | Apply a full armor set bonus |
| `Shoot()` | Customize projectile firing |
| `OnHitNPC()` | Apply an effect on a direct hit |
| `OnPickup()` | Customize pickup behavior |
| `AltFunctionUse()` | Handle alternate use |

Use `ModPlayer` when the effect needs player-specific state, such as a cooldown or a combo counter.

## Names and tooltips

Use localization files for item names and descriptions.

For example, for a mod named `MyMod` and an item named `BlueCrystal`, use the following localization keys.

```text
Mods.MyMod.Items.BlueCrystal.DisplayName
Mods.MyMod.Items.BlueCrystal.Tooltip
```

Use the player's requested name and description.

## Test an item

Run `validate_mod` and follow [mod-creator](../mod-creator/SKILL.md) for testing and delivery.

Check the behavior the player requested.

For equipment, compare the player's stats before equipping, while equipped and after removal.
For consumables, check the quantity consumed, the effect and its duration.
For weapons, check damage, attack behavior and resource consumption.
For placeable items, check placement, interaction and removal.

Report the checks completed and any behavior that still requires an in-game test.
