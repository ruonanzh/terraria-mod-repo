---
name: mod-sharing
description: Export a Terraria Resource Pack or TerrariaModder ZIP for a friend or explain how to share and test it.
---

For questions, explain the requirements without writing files.
Identify the platform, dependencies and destination.
Terraria Workshop accepts Resource Packs and worlds. Never send code mods there.

For a requested local export, use the bound project. Run `validate_mod` again if
the build is missing or stale. Use `export_mod` only after validation passes.
Review the file list. Stop if unexpected files appear.

- For a Resource Pack, expect `pack.json`, `Content/` and an optional `icon.png`
  directly at the ZIP root. Exclude README.txt and Workshop identity files.
  Test the ZIP and extracted directory separately with vanilla Terraria.
  Check the changed asset, disable the pack and confirm restoration after removal.
- For a code mod, expect one ID directory containing README.txt, the manifest,
  the entry DLL and owned assets. Follow [recipient checks](../../../docs/modder.md#sharing)
  in a clean environment. If the runtime is missing, explain how to obtain the matching fork.

Report the ZIP path and SHA-256. Ask separately before any upload or transfer.
Report export, load, in-game behavior, disabling and removal separately.
Mark untested platforms and effects as unverified.
