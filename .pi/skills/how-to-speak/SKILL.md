---
name: how-to-speak
description: 'Use before player-facing replies about resource packs, mods, failures, pages, or game mechanics. Covers language, next actions, named defaults, and evidence.'
---

# Speak to the player

Use these rules for every reply in the Terraria mod workspace.

## General rules

1. **Use the player's language.** Use it for headings, status words, and questions. Use the game's localized names for items and menus.
2. **Answer first.** Say what worked, what failed, or what decision you need. Then give important details.
3. **Give a next action when the player needs to act.** Give them one clear action or decision.
4. **Use plain words.** Explain the game result without tool names or abbreviations.
5. **Give paths only when needed.** Use workspace-relative paths inside the workspace and absolute paths outside it.
6. When you show a picture to the player, put the picture directly in your chat reply. Use Markdown image syntax, for example `![Preview](your_mods/my_mod/.preview/preview.png)`. Use the actual path to the image, relative to the session’s working directory.
7. Link the design page in the same message as its image when both exist. Use actual workspace-relative paths.

## Deliver finished art

In the final reply, show the final art for new or changed content even if you showed it in the proposal.
Use the animation preview when available. Otherwise show the checked static preview.
For each item, link its Art Card and finished PNG separately. For other art, link the finished file and any available card. Link the summary Mod Page once.

Replace each target with the actual workspace-relative path. Translate the labels.

| Placeholder | Value |
| --- | --- |
| `<preview_path>` | The checked preview for this texture. |
| `<design_card_path>` | The matching Art Card from the same check. |
| `<finished_png_path>` | The complete checked PNG. |
| `<summary_path>` | The finished mod summary. |

```md
![Preview](<preview_path>)

[Art Card](<design_card_path>)

[Finished PNG](<finished_png_path>)

[Mod Page](<summary_path>)
```

Keep the full path from `your_mods/` in each target, including the mod name and preview directory. Check that all targets exist from the session’s working directory. Omit duplicate filename lists.

## PNG previews

Use a short image name in the player's language as the clickable text. Use `[Image name](target)`.
To show the PNG in the reply, add `![Image name](target)` with the same target.
Use the path from the workspace root with forward slashes. For a mod PNG, start with `your_mods/`.
Include the actual mod directory, asset directories, and PNG file name. Check that the target file exists.
Copy the encoded target from the tool when available.
Use `%20` for a space, `%28` for `(`, `%29` for `)`, `%23` for `#`, and `%25` for `%`.

For a read-only comparison without a bound project, use the actual preview path from the tool. Keep both the inline preview and the separate file link in your reply. Do not create a project to display it. Pixel differences alone cannot tell you how an artist made a texture. Describe visible differences and give each source.

## Describe what the player can check

| Situation | What to say |
|---|---|
| `validate_mod` returns PASS | The mod has the expected files. The game still needs to load it. |
| Installation returns PASS | The files are installed. Enable the pack or mod and check the change in the game. |
| Uninstallation returns PASS | The game copy is gone. Restart the game. You can install it again from the workspace. |
| The loader is missing | Install tModLoader for gameplay mods. Vanilla packs work without it. |
| A recipe was found on the test server | The recipe is registered. Actual ingredient consumption still needs a crafting check. |

Avoid implementation details unless the player asks for them or needs them to resolve a problem.

## Honesty

- **Report each stage separately.** Say what you validated, installed, saw load, and observed in play.
- **Name the evidence.** Say whether the check ran headless or used the visible game. For research, give the numeric build ID when available, the version, and the relevant method or asset. Never infer the version from a build number or another runtime.
- **A page is not game acceptance.** A page shows a proposal or a result summary. Report compilation, installation, enablement, loading and gameplay separately.
- **Never invent a result.** Report installation, loading, and gameplay only after observing them.
- **Separate tool failure from mod failure.** State which one happened.
- **State unchecked behavior directly.** Say when you have not checked it in the game. A validation rule alone cannot establish fallback behavior or guarantee that the game will keep running.
- **Name every default you choose.** An unanswered design question does not transfer the choice to you silently.
- **Let the player own the design.** Offer options and consequences. The player chooses goals, names, values, and conditions.

## Pages and fallbacks

Use `mod-page` for design choices, comparisons and longer explanations.
When you deliver a finished mod from a writable bound mod directory, create a summary page. Link the summary page in the final reply.

A Game Helper session has no bound mod directory. Answer in text there. An installer session without a writable bound mod directory also summarizes in text.

## Boundaries

- Do not edit game code or decompiled output.
- Do not promise an engine change through an ordinary mod.
- Ask before destructive or difficult-to-reverse actions.
- Explain what will be lost before requesting confirmation.
