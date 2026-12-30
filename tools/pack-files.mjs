import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkedPath, portablePath } from "../.pi/lib/art-tool-files.ts";
import { readPaths, vanillaContentDir } from "../.pi/lib/game-paths.ts";

export const localFile = (value) =>
  /^file:\/\//i.test(value) ? fileURLToPath(value) : resolve(value);

export function assetFile(input, category) {
  const key = input.replaceAll("\\", "/");
  if (
    !key.endsWith(".xnb") &&
    (category === "Fonts"
      ? /^[\w-]+$/.test(key)
      : /^Sounds\/[\w/-]+$/.test(key))
  ) {
    const { gameDir, gameAssembly } = readPaths(process.cwd());
    if (!gameDir || !gameAssembly) throw Error("GAME_DIRECTORY_NOT_FOUND");
    const content = vanillaContentDir(gameDir, gameAssembly);
    return join(content, category === "Fonts" ? category : "", key + ".xnb");
  }
  return localFile(input);
}

// Stage the output beside the target so the input can also be the previous revision.
export async function writeAsset(out, extension, produce) {
  const cwd = process.cwd();
  const dest = resolve(out);
  const path = portablePath(cwd, dest);
  if (
    !/^your_mods\/[^/]+\//.test(path) ||
    !path.toLowerCase().endsWith(extension)
  )
    throw Error("INVALID_PATH");
  checkedPath(cwd, dest, "file");
  await mkdir(dirname(dest), { recursive: true });
  const tmp = await mkdtemp(join(dirname(dest), ".asset-"));
  try {
    const staged = join(tmp, "output" + extension);
    const result = await produce(staged);
    if (result.error || (result.status && result.status !== "ok"))
      throw Error(result.error || "xnb_" + result.status);
    await rename(staged, dest);
    return { result, path };
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

export function reportError(error) {
  console.error(
    "FAIL: " + (error.stderr?.trim().split("\n").at(-1) || error.message),
  );
  process.exitCode = 1;
}
