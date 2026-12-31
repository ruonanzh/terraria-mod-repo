---
name: font
description: Replace Terraria fonts, letters or numbers in a Resource Pack. Preview the finished text.
---

# Replace a font

Follow [mod creation](../mod-creator/SKILL.md) for the proposal,
validation and installation approval.

For changes to words or descriptions, follow
[localization](../localization/SKILL.md).

## Choose the font

Terraria uses five font resources.

| Font | Common uses |
| --- | --- |
| Item_Stack | Item quantities |
| Combat_Text | Normal combat numbers |
| Combat_Crit | Critical hit numbers |
| Mouse_Text | Tooltips, chat and regular UI text |
| Death_Text | Death messages and large UI text |

A font can appear in several parts of the game.
Explain shared changes that affect the request.

If the game uses an unexpected font,
check `Terraria.GameContent.FontAssets` and the relevant
draw call with [Game Inspector](../game-inspector/SKILL.md).

## Replace characters

Terraria loads DynamicSpriteFont XNB files.
Use a font supplied by the player or a font suitable for distribution.

Run the examples from the workspace root.
Use the attachment's `file://` URL or a local file path.

Example: replace the item quantity numbers.

```sh
node tools/font.mjs replace --target Item_Stack --font "<player_font_url>" --characters "0123456789" --out "your_mods/retro/pack/Content/Fonts/Item_Stack.xnb"
```

Example: replace only critical hit numbers.

```sh
node tools/font.mjs replace --target Combat_Crit --font "<player_font_url>" --characters "0123456789" --out "your_mods/retro/pack/Content/Fonts/Combat_Crit.xnb"
```

Example: replace English letters and keep the original Chinese characters.

```sh
node tools/font.mjs replace --target Mouse_Text --font "<player_font_url>" --characters "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz" --out "your_mods/retro/pack/Content/Fonts/Mouse_Text.xnb"
```

Example: replace all characters available in both fonts.

```sh
node tools/font.mjs replace --target Death_Text --font "<player_font_url>" --out "your_mods/retro/pack/Content/Fonts/Death_Text.xnb"
```

The CLI preserves characters that the supplied font does not contain.

To revise an existing font, use the finished XNB as the target
when you want to keep earlier changes.

## Preview the result

Use text that represents the player's request.
Include the player's language when the font displays words.

Example: preview the original combat font.

```sh
node tools/font.mjs preview --source Combat_Crit --text "123 456 7890" --out "your_mods/retro/.preview/crit_original.png"
```

Example: preview the finished combat font.

```sh
node tools/font.mjs preview --source "your_mods/retro/pack/Content/Fonts/Combat_Crit.xnb" --text "123 456 7890" --out "your_mods/retro/.preview/crit_v1.png"
```

Example: check English, Simplified Chinese and Traditional Chinese together.

```sh
node tools/font.mjs preview --source "your_mods/retro/pack/Content/Fonts/Mouse_Text.xnb" --text "Star Blade 123 <simplified_chinese_text> <traditional_chinese_text>" --out "your_mods/retro/.preview/menu_v1.png"
```

Use `preview_2d_asset` for a closer look when needed.

`preview_2d_asset`

```json
{"type":"image","source":"your_mods/retro/.preview/menu_v1.png"}
```

## Check and deliver

Validate the finished pack.

`validate_mod`

```json
{"modDir":"your_mods/retro"}
```

Show the finished sample on the Mod Page and in chat.

```md
![Original font](your_mods/retro/.preview/crit_original.png)

![New font](your_mods/retro/.preview/crit_v1.png)
```

For an approved client test, check the affected text,
spacing and unchanged characters.
