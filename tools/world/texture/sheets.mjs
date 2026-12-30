import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readPaths, vanillaContentDir } from "../../../.pi/lib/game-paths.ts";
import { MAX_IMAGE_PIXELS } from "../../../.pi/lib/art-png.ts";
import { paints, paintGroup, paintPixels, readXnbTexture } from "../../../vendor/tmodmanager/sprites.mjs";

const prefix = {
  tiles: "Tiles_",
  walls: "Wall_",
  items: "Item_",
  liquids: "Liquid_",
  treetops: "Tree_Tops_",
  treebranches: "Tree_Branches_",
  trunks: "Tiles_5_",
  shroomtops: "Shroom_Tops",
};

export function loadSheets(workspace) {
  const { gameDir, gameAssembly } = readPaths(workspace);
  const content = gameDir && vanillaContentDir(gameDir, gameAssembly ?? join(gameDir, "Terraria.exe"));
  const cache = new Map(), missing = new Set();

  function load(kind, id) {
    const name = prefix[kind] + (kind === "shroomtops" ? "" : id);
    try {
      if (content) {
        const xnb = readFileSync(join(content, "Images", name + ".xnb"));
        if (!(xnb[5] & 128) || xnb.readUInt32LE(10) <= MAX_IMAGE_PIXELS * 4 + 65536) {
          const image = readXnbTexture(xnb);
          if (image) return { ...image, naturalWidth: image.width, naturalHeight: image.height };
        }
      }
    } catch {
      // One damaged or unsupported texture should not hide the rest of the region.
    }
    missing.add(name);
    return null;
  }

  function sheet(kind, id, paint = 0, style = -1) {
    const tinted = paints(paint);
    const key = kind + ":" + id + (tinted ? ":" + paint + ":" + style : "");
    if (cache.has(key)) return cache.get(key);
    let image = tinted ? sheet(kind, id) : load(kind, id);
    if (tinted && image) {
      const rgba = Buffer.from(image.rgba);
      paintPixels(
        new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length),
        paint,
        paintGroup(kind, id, style),
        kind === "walls",
      );
      image = { ...image, rgba };
    }
    cache.set(key, image);
    return image;
  }
  return { sheet, missing };
}
