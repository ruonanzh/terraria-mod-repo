import { createHash } from "node:crypto";
import { mkdirSync, renameSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { requirePlain, sha } from "../../.pi/lib/mod-artifacts.ts";
import { readWld } from "../../vendor/terraria-world-file/codec.mjs";
import { worldPaths } from "./paths.ts";

const compress = promisify(gzip);
// The desktop text bridge reads up to 4 MiB. Each base64 part uses at most 3 MiB.
const partBytes = (3 * 1024 * 1024 * 3) / 4;
const maxPreviewBytes = 64 * 1024 * 1024;

export async function readProject(manifest) {
  const paths = worldPaths(manifest);
  const working = join(paths.world, "working");
  const target = join(working, "world.wld");
  if (!requirePlain(working)?.isDirectory() || !requirePlain(target)?.isFile())
    throw Error("Missing working world");
  const metadata = JSON.parse(await readFile(paths.file, "utf8"));
  if (metadata.version !== 1 || metadata.working?.wld !== "working/world.wld")
    throw Error("Invalid world manifest");
  return { ...paths, target, metadata };
}

// Selection and both editing paths publish the same preview. Only the editor
// uses a base revision. Scripts always operate on the chosen project copy.
export async function publish(context, bytes, editor) {
  const { world, file, metadata, target } = context;
  const stage = await mkdtemp(join(world, ".publish-"));
  try {
    const next = join(stage, "world.wld");
    if (bytes) await writeFile(next, bytes);
    const data = await readFile(bytes ? next : target);
    const {
      header,
      worldTiles: { tiles },
    } = await readWld(data);
    const hash = createHash("sha256").update(data).digest("hex");
    const view = join(world, "view");
    const cache = [];
    if (data.length <= maxPreviewBytes) {
      if (!requirePlain(view)) mkdirSync(view);
      const compressed = await compress(data, { level: 1 });
      const parts = Math.ceil(compressed.length / partBytes);
      for (let i = 0; i < parts; i++) {
        const part = compressed.subarray(i * partBytes, (i + 1) * partBytes);
        const name = i + ".txt";
        await writeFile(join(stage, name), part.toString("base64"));
        cache.push(name);
      }
      await writeFile(
        join(stage, "meta.json"),
        JSON.stringify({ version: 1, sha256: hash, bytes: data.length, parts }),
      );
      cache.push("meta.json");
    }
    const manifest = {
      ...metadata,
      name: header.mapName,
      seed: header.seedText,
      width: tiles.width,
      height: tiles.height,
      workingHashes: { wld: hash },
      lastEditorChangeId: editor?.changeId,
    };
    const updated = join(stage, "project.world.json");
    await writeFile(updated, JSON.stringify(manifest, null, 2) + "\n");
    if (editor && sha(file).slice(0, 32) !== editor.baseRevision) throw Error("World revision changed");
    // Publish the manifest last. Preserve any unrelated files in view/.
    for (const name of cache) renameSync(join(stage, name), join(view, name));
    if (bytes) renameSync(next, target);
    renameSync(updated, file);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const { file } = worldPaths(process.argv[2], process.cwd());
  await publish(await readProject(file));
}
