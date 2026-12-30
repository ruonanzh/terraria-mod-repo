import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { project, requirePlain } from "../../.pi/lib/mod-artifacts.ts";
import { readWld, writeWld } from "../../vendor/terraria-world-file/codec.mjs";

const opened = new WeakMap();

async function workingFile(file) {
  const world = dirname(file);
  const worlds = dirname(world);
  const root = dirname(worlds);
  if (basename(file) !== "project.world.json" || basename(worlds) !== "worlds")
    throw new Error("Expected your_mods/<project>/worlds/<id>/project.world.json");
  project(dirname(dirname(root)), root);
  const working = join(world, "working");
  const target = join(working, "world.wld");
  if (![worlds, world, working].every(path => requirePlain(path)?.isDirectory()) ||
      !requirePlain(file)?.isFile() || !requirePlain(target)?.isFile())
    throw new Error("Missing world manifest or working file");
  const metadata = JSON.parse(await readFile(file, "utf8"));
  if (metadata.version !== 1 || metadata.working?.wld !== "working/world.wld")
    throw new Error("Invalid world manifest");
  return target;
}

export async function open(manifest) {
  const file = resolve(manifest);
  const target = await workingFile(file);
  const world = { wld: await readWld(await readFile(target)) };
  opened.set(world, file);
  return world;
}

export async function save(world) {
  const file = opened.get(world);
  if (!file) throw new TypeError("Expected a world returned by open");
  const target = await workingFile(file);
  // Match the reader's representation of an unnamed chest. Since v294,
  // each chest stores its own slot count.
  for (const chest of world.wld.chests.chests) {
    if (chest.name === "") delete chest.name;
    if (world.wld.fileFormatHeader.version >= 294) chest.maxItems ??= chest.items.length;
  }
  const bytes = writeWld(world.wld);
  const temp = join(dirname(target), randomUUID() + ".wld");
  try {
    await writeFile(temp, bytes, { flag: "wx" });
    // Reopen the file that will become the working copy before publishing it.
    await readWld(await readFile(temp));
    await rename(temp, target);
  } finally {
    await rm(temp, { force: true });
  }
}
