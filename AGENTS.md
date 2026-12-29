# Terraria

Use the player's language. Consult the relevant [skills](.pi/skills/) and [knowledge index](docs/INDEX.md).
Start with [workspace setup](.pi/skills/setup-workspace/SKILL.md) and [mod creation](.pi/skills/mod-creator/SKILL.md).
See [TerrariaModder](.pi/skills/terraria-modder/SKILL.md) for C# mods and [Game Inspector](.pi/skills/game-inspector/SKILL.md) for code queries.
Read the original game and Workshop files without changing them. Keep decompiled code local.
Answer questions without creating a project.

Write only inside the bound project under your_mods/. Keep proposals and tests in .preview/.
Use one project layout. Put vanilla resources under `pack/` or TerrariaModder sources under `modder/`. Preserve legacy `src/` projects without building them.
Run game tests only with explicit player approval. Use `run_mod` only for trusted code in the isolated offline client. Never use personal saves.
Use the matching example in [reference](reference/example_mod/).
Only the installation tool may deploy or remove a package. Preserve player saves and other mods.
