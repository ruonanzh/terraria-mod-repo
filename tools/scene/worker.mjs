// A fresh worker shares the offline world renderer without loading its ESM cache into Agent Host.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parentPort, workerData } from "node:worker_threads";
import { decodePng, encodePng } from "../../.pi/lib/art-png.ts";
import { readPaths, vanillaContentDir } from "../../.pi/lib/game-paths.ts";
import { readXnbTexture } from "../../vendor/tmodmanager/sprites.mjs";
import { characterScene } from "./character.mjs";
import { furnitureKey, terrainScene } from "./terrain.mjs";

async function render({ cwd, mod, type, key, bytes, itemId }) {
  const { gameDir, gameAssembly } = readPaths(cwd);
  if (!key && type === "furniture") key = furnitureKey(itemId);
  if (!gameDir || !key?.startsWith("Images/")) return {};
  const content = vanillaContentDir(
    gameDir,
    gameAssembly ?? join(gameDir, "Terraria.exe"),
  );
  let original;
  try {
    original = readXnbTexture(readFileSync(join(content, key + ".xnb")));
  } catch {
    return {};
  }
  const result = { key, original: encodePng(original) };
  const replacement = decodePng(Buffer.from(bytes));
  if (
    original.width !== replacement.width ||
    original.height !== replacement.height
  )
    return result;
  const build =
    type === "wearable" || type === "mount" ? characterScene : terrainScene;
  const scene = await build({
    cwd,
    mod,
    type,
    key,
    original,
    replacement,
    itemId,
  });
  return { ...result, ...scene };
}
parentPort.postMessage(await render(workerData));
