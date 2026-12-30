import { readFile } from "node:fs/promises";
import { readWld, writeWld } from "../../vendor/terraria-world-file/codec.mjs";
import { publish, readProject } from "./view-cache.mjs";

const opened = new WeakMap();

export async function open(manifest) {
  const { file, target } = await readProject(manifest);
  const world = { wld: await readWld(await readFile(target)) };
  opened.set(world, file);
  return world;
}

export async function save(world, editor) {
  const file = opened.get(world);
  if (!file) throw new TypeError("Expected a world returned by open");
  const context = await readProject(file);
  // Match the reader's representation of an unnamed chest. Since v294,
  // each chest stores its own slot count.
  for (const chest of world.wld.chests.chests) {
    if (chest.name === "") delete chest.name;
    if (world.wld.fileFormatHeader.version >= 294) chest.maxItems ??= chest.items.length;
  }
  await publish(context, writeWld(world.wld), editor);
}
