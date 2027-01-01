# tModManager sprite renderer

MIT, copyright 2026 Jtgabry. See [LICENSE](LICENSE).
Source at [85bad355](https://github.com/Jtgabry/tmodmanager/tree/85bad355a0026ed74785eeeba73b9880e05f3066):
[frontend/src/pages/world/tileSprites.ts](https://github.com/Jtgabry/tmodmanager/blob/85bad355a0026ed74785eeeba73b9880e05f3066/frontend/src/pages/world/tileSprites.ts)
and [agent/src/xnb.ts](https://github.com/Jtgabry/tmodmanager/blob/85bad355a0026ed74785eeeba73b9880e05f3066/agent/src/xnb.ts).

To rebuild, put those files beside an entry.ts with these exports:

```ts
export { drawSprites, paints, paintGroup, paintPixels } from "./tileSprites";
export { readXnbTexture } from "./xnb";
```

Run esbuild 0.27.7 with `entry.ts --bundle --platform=node --target=node22 --format=esm --outfile=sprites.mjs`.
Unused browser loaders are excluded. The Node pixel surface, save adapter, displays
and lighting live in tools/world/texture. No game textures are distributed here.

After a rebuild, keep the local `source.drawFramed` hook in the tile pass
before the negative frame check. A track can have a valid second ID of -1.
