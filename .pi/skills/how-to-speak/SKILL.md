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
6. Show images inline with Markdown. Link the corresponding page in the same reply when available.

## Deliver a world

Share the finished Mod Page, the World Editor link and the working world file.
Use the actual workspace-relative paths and translate the labels.
If the editor is open, tell the player to refresh it.

```markdown
[Open in World Editor](your_mods/<project>/worlds/<world_id>/project.world.json)

[World file](your_mods/<project>/worlds/<world_id>/working/world.wld)
```

## Deliver finished art

Show the Animation preview or Preview PNG when available.
Link the Art Card so the player can compare the artwork and leave comments.
Include the Finished PNG and the finished Mod Page.

Use the returned paths for the selected version.
Translate the labels and skip files that do not exist.

Example: deliver a furniture replacement.

```md
![Wooden Chair](your_mods/walnut/.preview/Tiles_15.preview.png)

[Art Card](your_mods/walnut/.preview/Tiles_15.modpage.html)

[Finished PNG](your_mods/walnut/pack/Content/Images/Tiles_15.png)

[Mod Page](your_mods/walnut/.preview/summary.modpage.html)
```

Example: deliver an animated replacement.

```md
![Bunny animation](your_mods/bunny/.preview/bunny_v1.preview.apng)

[Art Card](your_mods/bunny/.preview/bunny_v1.modpage.html)

[Finished PNG](your_mods/bunny/.preview/bunny_v1.png)

[Mod Page](your_mods/bunny/.preview/summary.modpage.html)
```

## Deliver audio and fonts

Link each distinct recording once.
For [music](../music/SKILL.md#check-and-deliver), link the audio in the pack.
For [sound effects](../sound/SKILL.md#check-and-deliver), link the WAV preview.
For [fonts](../font/SKILL.md#check-and-deliver), show the finished PNG sample.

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
| A pack or code mod passes validation | The mod has the expected files. The game still needs to load it. |
| A world passes validation | The file is readable. Report any gameplay checks separately. |
| A world is installed | Give the client and the actual world name. Tell the player where to select it. |
| A pack or code mod is installed | Name the client and explain the next step to enable or reload the package. |
| The loader is missing | Code mods use the pinned TerrariaModder fork in an isolated offline session. Vanilla packs work without it. |
| A code mod loaded | Name the platform, runtime and mod version. State which effects you observed. |

Avoid implementation details unless the player asks for them or needs them to resolve a problem.

## Honesty

- **Report each stage separately.** Say what you validated, installed, saw load and observed in play.
- **Name the evidence.** Distinguish offline checks from observations in the game client. State what remains untested.
- **For research**, give the version and build ID when available. Cite the relevant method or asset. Never infer the version from a build number.
- **Separate tool failure from mod failure.** State which one happened.
- **Name every default you choose.** An unanswered design question does not transfer the choice to you silently.
- **Let the player own the design.** Offer options and consequences. The player chooses goals, names, values, and conditions.

## Pages and fallbacks

For a proposal, follow [Mod Page](../mod-page/SKILL.md). For a finished mod, link the summary page once.
Answer questions in chat when no project is bound.

A Game Helper session has no bound mod directory. Answer in text there. An installer session without a writable bound mod directory also summarizes in text.

## Boundaries

- Do not edit game code or decompiled output.
- Do not promise an engine change through an ordinary mod.
- Ask before destructive or difficult-to-reverse actions.
- Explain what will be lost before requesting confirmation.
