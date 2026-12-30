import { randomBytes } from "node:crypto";
import { mkdir, open, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { requirePlain } from "../../.pi/lib/mod-artifacts.ts";
import { writeWld } from "../../vendor/terraria-world-file/codec.mjs";
import { FileReader } from "../../vendor/terraria-world-file/index.mjs";

// WorldFile.GetAllMetadata reads the display name at the first section pointer.
// Read only the start of each local save, even for large worlds.
async function displayName(path) {
  const file = await open(path, "r");
  try {
    const bytes = new Uint8Array(4096);
    const { bytesRead } = await file.read(bytes);
    const { reader } = await new FileReader().loadBuffer(bytes.buffer);
    reader.setSection(0, bytesRead);
    const version = reader.readInt32();
    if (version >= 88) {
      reader.offset = version >= 135 ? 26 : 6;
      reader.offset = reader.readInt32();
    }
    return reader.readString();
  } finally {
    await file.close();
  }
}

export async function installWorld(world, save) {
  const dir = join(save, "Worlds");
  requirePlain(save);
  requirePlain(dir);
  await mkdir(dir, { recursive: true });
  const names = new Set();
  for (const item of await readdir(dir, { withFileTypes: true })) {
    if (!item.isFile() || !/\.wld$/i.test(item.name)) continue;
    const name = await displayName(join(dir, item.name)).catch(() => undefined);
    if (name) names.add(name.toLowerCase());
  }

  const original = world.header.mapName;
  // Use the same cross-platform filename for concurrent copies of the same name.
  // The filename limit does not change the name displayed in the game.
  const stem = Array.from(original.replace(/[\x00-\x1f<>:"/\\|?*]/g, "_")).slice(0, 48).join("");
  // A fresh GUID gives each copy its own exploration map. The codec also
  // updates the footer when the displayed name changes.
  world.header.guid = new Uint8Array(randomBytes(16));
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? "" : " (" + n + ")";
    const name = original + suffix;
    if (names.has(name.toLowerCase())) continue;
    world.header.mapName = name;
    const path = join(dir, "World_" + stem + suffix + ".wld");
    try {
      await writeFile(path, writeWld(world), { flag: "wx" });
      return { name, path };
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
}
