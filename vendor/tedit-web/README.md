# TEdit Web renderer

This directory contains the color tables and tile rendering path from
[TEdit Web at 03331d4](https://github.com/TEdit/terraria-map-editor-web/tree/03331d4ba37fb6a873c35c28c646958e9c677615)
under the [MIT license](LICENSE). The checked-in JavaScript files match
`src/utils/` in that revision with line endings normalized to LF.

The world viewer uses TEdit Web's palette, tile variants, paint, coatings, liquids and
backgrounds. The worker reads the map's `.wld` bytes with the separately vendored
[Terraria world reader](../terraria-world-file/README.md). It draws the whole world
once, transfers one row-major RGBA buffer with one pixel per tile, and keeps the parsed tiles for hover and chest queries.
Wiring is hidden in the world view. The editor supplies the worker source through
a Blob URL so it can launch inside the sandbox.

## Rebuild

Run from the repository root with Node.js 22 or later. Replace
`PATH_TO_BUILD_TOOLS` with a scratch directory. The editor and its worker use the
committed bundle at runtime.

```sh
npm install --prefix "PATH_TO_BUILD_TOOLS" --no-save --package-lock=false esbuild@0.25.12
node scripts/build-world-viewer.mjs "PATH_TO_BUILD_TOOLS"
node scripts/build-world-viewer.mjs "PATH_TO_BUILD_TOOLS" --check
node --test scripts/test-world-renderer.mjs
```
