---
name: localization
description: Find and replace existing Terraria text in a Resource Pack.
---

# Replace game text

Follow [mod creation](../mod-creator/SKILL.md) for the proposal, validation and installation approval.

## Find the key

Example: find the item name from the text on the screen.

`find_game_text`

```json
{"query":"Fallen Star"}
```

Example: check the Traditional Chinese label by key.

`find_game_text`

```json
{"query":"UI.ResourcePacks","language":"zh-Hant"}
```

Example: find labels that share the same wording.

`find_game_text`

```json
{"query":"Settings","language":"en-US"}
```

If several keys match, check where the game uses them with [Game Inspector](../game-inspector/SKILL.md).
`UI.ResourcePacks` is the list title. `Workshop.HubResourcePacks` is the button in the Workshop hub.

## Replace the selected text

Use `pack/Content/Localization/<language>.json`. Write only the changed entries for each requested language.
Use `en-US` for English, `zh-Hans` for Simplified Chinese and `zh-Hant` for Traditional Chinese.

Example: change an item name and the shared mana tooltip in English.
The tooltip change affects all items that use this key.

`pack/Content/Localization/en-US.json`

```text
{
  "ItemName": { "FallenStar": "Starlit Shard" },
  "CommonItemTooltip": { "UsesMana": "Costs {0} mana" }
}
```

Split the key at the first dot. Keep any other dots in the entry name.
Keep placeholders such as `{0}`, `{Name}` and conditions such as `{?Flag}`.
For a single label, change its own entry. Other labels can share a reference such as `{$LegacyMenu.168}`.
Keep any `$` suffix when you replace a specific language variant.

## Check the result

`validate_mod`

```json
{"modDir":"your_mods/star"}
```

A valid JSON file does not prove the game displays the change.
For an approved client test, compare the changed label, an unchanged label and another language.
Disable the pack and check the original text. See the [menu example](../../../reference/example_mod/resource_pack/pack/Content/Localization/en-US.json).
