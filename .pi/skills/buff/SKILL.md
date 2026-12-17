---
name: buff
description: Create, apply or modify Terraria buffs and debuffs for players and NPCs. Covers stat bonuses, potion effects, weapon effects, duration, stacking and status icons.
---

# Buffs and debuffs

Use `ModBuff` to create a new buff or debuff.
Use `GlobalBuff` to modify an existing buff.

Follow [items](../item/SKILL.md) for potions, weapons, accessories and other items that apply buffs.

The C# examples below use `Terraria`, `Terraria.ID` and `Terraria.ModLoader`.

## Find an existing buff

Search [buffs.tsv](../../../docs/game-data/buffs.tsv) by name, internal key or buff ID.

For example, find the vanilla Swiftness buff.

```sh
rg -w 'Swiftness' docs/game-data/buffs.tsv
```

Use an existing buff when its effect matches the player's request.

For a custom effect, find a similar vanilla buff as a reference.
Use `inspect_game_code` with `source=tml` to check how the game applies its effects.

## Apply an existing buff

Use `AddBuff()` to apply a buff to a player or NPC.

Duration uses ticks. One second is 60 ticks.

### Apply a buff to a player

For example, grant Ironskin for 30 seconds.

```csharp
player.AddBuff(BuffID.Ironskin, 30 * 60);
```

### Apply a debuff to an enemy

For example, poison an enemy for five seconds.

```csharp
target.AddBuff(BuffID.Poisoned, 5 * 60);
```

Some enemies are immune to specific debuffs.
Check `target.buffImmune` when an effect does not appear.

### Common vanilla buffs

| Effect | Buff ID |
| --- | --- |
| Swiftness | `BuffID.Swiftness` |
| Ironskin | `BuffID.Ironskin` |
| Regeneration | `BuffID.Regeneration` |
| Obsidian Skin | `BuffID.ObsidianSkin` |
| Magic Power | `BuffID.MagicPower` |
| Well Fed | `BuffID.WellFed` |
| Poisoned | `BuffID.Poisoned` |
| On Fire | `BuffID.OnFire` |
| Ichor | `BuffID.Ichor` |

## Create a custom buff

Create a class that inherits from `ModBuff`.
Apply the effect in `Update()` while the buff is active.

For example, create a buff that increases movement speed by 40 percent.

```csharp
using Terraria;
using Terraria.ModLoader;

namespace MyMod.Buffs;

public sealed class Accelerated : ModBuff
{
    public override void Update(Player player, ref int buffIndex)
    {
        player.moveSpeed += 0.40f;
    }
}
```

Apply the new buff with `ModContent.BuffType<T>()`.

```csharp
player.AddBuff(
    ModContent.BuffType<Accelerated>(),
    8 * 60 * 60
);
```

The duration in this example is eight minutes.

## Create a custom debuff

Set `Main.debuff[Type] = true` in `SetStaticDefaults()`.

For example, create a debuff that reduces the player's defense by 10.

```csharp
public sealed class Weakened : ModBuff
{
    public override void SetStaticDefaults()
    {
        Main.debuff[Type] = true;
    }

    public override void Update(Player player, ref int buffIndex)
    {
        player.statDefense -= 10;
    }
}
```

Use `Update(NPC npc, ref int buffIndex)` for effects that apply to NPCs.

A buff can implement both update methods when it affects players and NPCs differently.

## Modify an existing buff

Use `GlobalBuff` and check the buff type before applying the change.

For example, increase the vanilla Ironskin defense bonus from 8 to 12.

```csharp
public sealed class StrongerIronskin : GlobalBuff
{
    public override void Update(
        int type, Player player, ref int buffIndex)
    {
        if (type == BuffID.Ironskin)
            player.statDefense += 4;
    }
}
```

The vanilla effect already grants 8 defense. This example adds another 4.

Changing an existing buff affects every source that applies it.
If the player wants a stronger effect from one specific potion, give that potion its own buff.

Update the displayed description when the effect changes.

## Player effects

Apply temporary stat bonuses in `Update(Player player, ref int buffIndex)`.

| Effect | Example |
| --- | --- |
| Increase movement speed by 20 percent | `player.moveSpeed += 0.20f` |
| Add 10 defense | `player.statDefense += 10` |
| Add 50 maximum health | `player.statLifeMax2 += 50` |
| Add 40 maximum mana | `player.statManaMax2 += 40` |
| Increase all damage by 10 percent | `player.GetDamage(DamageClass.Generic) += 0.10f` |
| Increase melee damage by 15 percent | `player.GetDamage(DamageClass.Melee) += 0.15f` |
| Add 5 percentage points of critical strike chance | `player.GetCritChance(DamageClass.Generic) += 5f` |
| Increase health regeneration | `player.lifeRegen += 4` |

The game calls `Update()` repeatedly while the buff is active.

Use temporary stat fields for continuous bonuses.
Apply one-time actions, such as instant healing, when the item is used or the effect is triggered.

Use `ModPlayer` for player-specific state such as counters, cooldowns and stack counts.

## NPC effects

Use `ModBuff` to define the debuff and `GlobalNPC` for effects that depend on combat events.

For example, make an affected enemy take 20 percent more final damage.

```csharp
public sealed class Vulnerable : ModBuff
{
    public override void SetStaticDefaults()
    {
        Main.debuff[Type] = true;
    }
}
```

```csharp
public sealed class VulnerableEffect : GlobalNPC
{
    public override void ModifyIncomingHit(
        NPC npc, ref NPC.HitModifiers modifiers)
    {
        if (npc.HasBuff<Vulnerable>())
            modifiers.FinalDamage *= 1.20f;
    }
}
```

For damage over time, use `GlobalNPC.UpdateLifeRegen()`.

For example, deal approximately 10 damage per second while a custom Burning debuff is active.

```csharp
public sealed class BurningEffect : GlobalNPC
{
    public override void UpdateLifeRegen(
        NPC npc, ref int damage)
    {
        if (!npc.HasBuff<Burning>())
            return;

        if (npc.lifeRegen > 0)
            npc.lifeRegen = 0;

        npc.lifeRegen -= 20;
        damage = System.Math.Max(damage, 10);
    }
}
```

Define `Burning` as a `ModBuff` with `Main.debuff[Type] = true`.

## Apply buffs from items

### Potions and food

Set `Item.buffType` and `Item.buffTime` in the item's `SetDefaults()`.

For example, give a potion the custom Accelerated buff for eight minutes.

```csharp
Item.buffType = ModContent.BuffType<Accelerated>();
Item.buffTime = 8 * 60 * 60;
```

### Weapons

For a direct weapon hit, use `ModItem.OnHitNPC()`.

For example, apply On Fire for five seconds.

```csharp
public override void OnHitNPC(
    Player player,
    NPC target,
    NPC.HitInfo hit,
    int damageDone)
{
    target.AddBuff(BuffID.OnFire, 5 * 60);
}
```

For a projectile hit, apply the effect in `ModProjectile.OnHitNPC()`.

```csharp
public override void OnHitNPC(
    NPC target,
    NPC.HitInfo hit,
    int damageDone)
{
    target.AddBuff(BuffID.OnFire, 5 * 60);
}
```

### Accessories

For an effect that lasts only while equipped, apply the stat bonus directly in `UpdateAccessory()`.

Use a separate buff when the player wants a visible status icon or an effect that continues after the accessory is removed.

## Duration and stacking

Applying the same buff again normally keeps the longer duration.
It does not create another independent copy of the buff.

For example, applying a 30-second buff with 10 seconds remaining normally restores the duration to 30 seconds.

### Add duration

Override `ReApply()` to add the new duration to the remaining time.

For example, accumulate up to five minutes.

```csharp
public override bool ReApply(
    Player player, int time, int buffIndex)
{
    player.buffTime[buffIndex] = System.Math.Min(
        player.buffTime[buffIndex] + time,
        5 * 60 * 60
    );

    return true;
}
```

### Stack effect strength

For a buff that becomes stronger with each application, store the stack count on the affected player or NPC.

Use `ReApply()` to increase the count.
Apply the combined effect in `Update()` and clear the count when the buff expires.

Different buff types can be active at the same time.
Decide whether a custom buff should coexist with a similar vanilla buff.

### Check or remove a buff

```csharp
bool active = player.HasBuff(BuffID.Ironskin);

player.ClearBuff(BuffID.Ironskin);
```

## Buff properties

Set shared buff properties in `SetStaticDefaults()`.

| Property | Purpose |
| --- | --- |
| `Main.debuff[Type]` | Mark the effect as a debuff |
| `Main.buffNoTimeDisplay[Type]` | Hide the remaining duration |
| `Main.buffNoSave[Type]` | Exclude the buff from saved player data |
| `Main.pvpBuff[Type]` | Allow the buff in applicable PvP situations |
| `Main.vanityPet[Type]` | Mark a vanity pet buff |
| `Main.lightPet[Type]` | Mark a light pet buff |

## Buff icons and localization

Each custom buff needs an icon.
By default, place the PNG beside the buff class with the same name.

For example:

```text
Buffs/
    Accelerated.cs
    Accelerated.png
```

Use a vanilla buff icon as a reference for dimensions and style.
Follow [static images](../2d-static/SKILL.md) for new artwork and recoloring.

For a mod named `MyMod` and a buff named `Accelerated`, use the following localization keys.

```text
Mods.MyMod.Buffs.Accelerated.DisplayName
Mods.MyMod.Buffs.Accelerated.Description
```

The description should explain the effect in the player's language.

## Test a buff

Run `validate_mod` and follow [mod-creator](../mod-creator/SKILL.md) for testing and delivery.

Compare the affected stats before applying the buff, while it is active and after it expires.

Check the duration and what happens when the same buff is applied again.

For an NPC debuff, test an affected enemy and an unaffected enemy.
For a modified vanilla buff, check that unrelated buffs retain their original behavior.

Report the checks completed and any behavior that still requires an in-game test.
