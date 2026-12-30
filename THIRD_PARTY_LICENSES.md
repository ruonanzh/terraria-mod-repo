# Sources and licenses

- Internal AOTA revision 4d2fb22 supplies the editor, feedback contract, PNG codec, testing harness and writing checks. The five skills, tool guidance, Steam discovery, state updates and install transactions adapt its workflows and tests.
- Internal STS2 revision 6a9e411 supplies .NET discovery, inspection tests and PNG link guidance.
- C# Game Inspector supplies the query library, precompiled probe and game-inspector skill. See the [pinned revision](vendor/csharp-game-inspector/revision.json) and [probe licenses](tools/api-probe/LICENSES.md).
- MonoGame revision 16cfb481c331cefef07f686a9649ad04ad70de96 supplies the LZX decoder under [Ms-PL](tools/xnb-reader/LICENSE.txt). Retain the source notices.
- TEdit's Terraria world reader and writer use the [MIT license](vendor/terraria-world-file/LICENSE). See the [source revision and build instructions](vendor/terraria-world-file/README.md).
- TerraMod, ModCheck and the localization checks informed the test cases. Game files are not distributed.
- Code mods use the [TerrariaModder fork](https://github.com/ruonanzh/terraria-modder/tree/a7b34ca72b20c57346a808feea00bad475948dbf) and Lib.Harmony 2.4.2. The [MIT license](tools/modder-compiler/LICENSE.txt) covers the bundled build tool compiled from the fork. Runtime setup downloads the fork sources and Harmony separately.
- The world map uses [TEdit Web](vendor/tedit-web/README.md) under the [MIT license](vendor/tedit-web/LICENSE).
- The texture preview uses [tModManager](vendor/tmodmanager/README.md) under the [MIT license](vendor/tmodmanager/LICENSE).
