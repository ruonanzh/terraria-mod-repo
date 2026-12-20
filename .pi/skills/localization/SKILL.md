---
name: localization
description: Replace existing Terraria language keys in a vanilla resource pack and check the active language.
---

# Replace a label

Check the original key, wording and placeholders in the installed build.
Use [the menu example](../../../reference/example_mod/resource_pack/pack/Content/Localization/en-US.json).
Write only changed keys in `pack/Content/Localization/en-US.json` for English.
Keep the nested JSON structure. Use a separate file for each requested language.
Run `validate_mod`. JSON syntax alone cannot prove the game uses a key.
Check `UI.ResourcePacks` in English, compare `UI.Workshop` and an unchanged language, then disable and re-enable twice.
