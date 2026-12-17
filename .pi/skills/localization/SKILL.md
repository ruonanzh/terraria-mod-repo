---
name: localization
description: Create or modify Terraria tModLoader localization files for item names, tooltips, buffs, NPCs, projectiles, dialogue and custom messages.
---

# Localization

Use HJSON files to provide names, descriptions and other player-facing text.

Use the player's requested wording and language.
Keep internal class names and localization keys consistent across languages.

## Localization files

For a new mod, use one file per language under the mod's `Localization` directory.

For example, a mod named `MyMod` with English and Simplified Chinese translations has this structure.

```text
src/
    MyMod/
        build.txt
        Items/
            BlueCrystal.cs
        Buffs/
            Accelerated.cs
        Localization/
            en-US.hjson
            zh-Hans.hjson
```

Use the exact language codes supported by Terraria.

| Language | Filename |
| --- | --- |
| English | `en-US.hjson` |
| Simplified Chinese | `zh-Hans.hjson` |

English is the default fallback language.

Use `en-US.hjson` instead of `en_US.hjson`.

## Write translations

Start with `Mods`, followed by the internal mod name, content category and internal content name.

For example, localize a Blue Crystal item and an Accelerated buff in `MyMod`.

### English

`Localization/en-US.hjson`

```hjson
Mods: {
    MyMod: {
        Items: {
            BlueCrystal: {
                DisplayName: Blue Crystal
                Tooltip: A crystal that glows with blue light
            }
        }

        Buffs: {
            Accelerated: {
                DisplayName: Accelerated
                Description: Movement speed increased by 40%
            }
        }
    }
}
```

### Simplified Chinese

`Localization/zh-Hans.hjson`

```hjson
Mods: {
    MyMod: {
        Items: {
            BlueCrystal: {
                DisplayName: 蓝色水晶
                Tooltip: 一颗散发蓝色光芒的水晶
            }
        }

        Buffs: {
            Accelerated: {
                DisplayName: 疾行
                Description: 移动速度提高 40%
            }
        }
    }
}
```

Keep the same keys in both files. Translate only the values.

Replace `MyMod`, `BlueCrystal` and `Accelerated` with the actual internal names.

## Common localization keys

| Content | Localization key |
| --- | --- |
| Item name | `Mods.MyMod.Items.BlueCrystal.DisplayName` |
| Item tooltip | `Mods.MyMod.Items.BlueCrystal.Tooltip` |
| Buff name | `Mods.MyMod.Buffs.Accelerated.DisplayName` |
| Buff description | `Mods.MyMod.Buffs.Accelerated.Description` |
| NPC name | `Mods.MyMod.NPCs.CrystalMerchant.DisplayName` |
| Projectile name | `Mods.MyMod.Projectiles.CrystalBolt.DisplayName` |

Items use `Tooltip`. Buffs use `Description`.

The default content name comes from the C# class name.
The namespace and directory structure do not add extra levels to these keys.

tModLoader automatically looks up the standard display names and descriptions.

## Multiline tooltips

Use a quoted HJSON string with `\n` for line breaks.

```hjson
Tooltip: "Increases magic damage by 30%\nLasts 5 minutes"
```

```hjson
Tooltip: "魔法伤害提高 30%\n持续 5 分钟"
```

Keep gameplay values consistent with the implementation.

## Custom messages

Use custom keys for dialogue, notifications, interface text and other messages.

For example, add two messages to the English localization file.

```hjson
Mods: {
    MyMod: {
        Messages: {
            CrystalActivated: The crystal begins to glow.
            DamageBonus: "Damage increased by {0}%"
        }
    }
}
```

Add the matching translations to the Chinese localization file.

```hjson
Mods: {
    MyMod: {
        Messages: {
            CrystalActivated: 水晶开始发光。
            DamageBonus: "伤害提高 {0}%"
        }
    }
}
```

Read custom messages in C# with `Terraria.Localization`.

```csharp
using Terraria.Localization;
```

```csharp
string message = Language.GetTextValue(
    "Mods.MyMod.Messages.CrystalActivated"
);
```

Pass values to numbered placeholders when the text depends on gameplay values.

```csharp
string bonus = Language.GetTextValue(
    "Mods.MyMod.Messages.DamageBonus", 30
);
```

Keep the same placeholders in every translation.

## Change vanilla descriptions

When changing an existing item's behavior, update its tooltip if the original description becomes inaccurate.

Use `GlobalItem.ModifyTooltips()` for item tooltips.
Use `GlobalBuff.ModifyBuffText()` for buff descriptions.

For example, when Ironskin grants 20 defense, define a custom description.

```hjson
Mods: {
    MyMod: {
        Messages: {
            IronskinDescription: Increases defense by 20
        }
    }
}
```

Read the matching key in `GlobalBuff`.

```csharp
public sealed class IronskinText : GlobalBuff
{
    public override void ModifyBuffText(
        int type,
        ref string buffName,
        ref string tip,
        ref int rare)
    {
        if (type == BuffID.Ironskin)
        {
            tip = Language.GetTextValue(
                "Mods.MyMod.Messages.IronskinDescription"
            );
        }
    }
}
```

The potion tooltip and the active buff description are separate text entries.
Update both when the change affects both descriptions.

## Work with existing localization files

Some existing mods use filenames that include a localization key prefix.

For example, `en-US_Mods.MyMod.hjson` already supplies the `Mods.MyMod` prefix.

In that file, start the content directly with the category.

```hjson
Items: {
    BlueCrystal: {
        DisplayName: Blue Crystal
    }
}
```

Keep the existing project's naming convention.
Include each part of the localization key only once.

## Test localization

Run `validate_mod` and follow [mod-creator](../mod-creator/SKILL.md) for testing and delivery.

Check that the game resolves the expected names and descriptions in each supported language.

For a custom key, inspect the resolved text.

```csharp
string text = Language.GetTextValue(
    "Mods.MyMod.Messages.CrystalActivated"
);
```

If the game displays a localization key or an unexpected default name, check:

- The language filename.
- The internal mod name and content name.
- The HJSON nesting and filename prefix.
- The exact key used in C#.

A successful build alone does not verify the displayed translations.
