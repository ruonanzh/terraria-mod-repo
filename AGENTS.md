# Terraria

Use the player's language. Consult the relevant [skills](.pi/skills/) and [knowledge index](docs/INDEX.md).
Start with [workspace setup](.pi/skills/setup-workspace/SKILL.md) and [mod creation](.pi/skills/mod-creator/SKILL.md).
See [TerrariaModder](.pi/skills/terraria-modder/SKILL.md) for C# mods and [Game Inspector](.pi/skills/game-inspector/SKILL.md) for code queries.
Read the original game and Workshop files without changing them. Keep decompiled code local.
Answer questions without creating a project.

Write only inside the bound project under your_mods/. Keep proposals and tests in .preview/.
Put Resource Packs under `pack/` or TerrariaModder sources under `modder/`. Preserve legacy `src/` projects without building them.
Keep selected worlds under `worlds/<id>/`. See [world generation](.pi/skills/world-generation/SKILL.md) and [world editing](.pi/skills/world-edit/SKILL.md).
Run game tests only with explicit player approval. Use `run_mod` only for trusted code in the isolated offline client. Never use personal saves.
Use the matching example in [reference](reference/example_mod/).
Use `install_mod` to install or remove packages and world presets. Players create saves from presets in TerrariaModder. Preserve player saves and other mods.
