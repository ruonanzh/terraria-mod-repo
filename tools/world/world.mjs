import { constants } from "node:fs";
import { open, readFile, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { FileReader } from "../../vendor/terraria-world-file/index.mjs";

// Allow space for a densely filled large world while bounding input allocation.
const maxWorldBytes = 512 * 1024 * 1024;

async function readIdTable(name) {
  const url = new URL(`../../docs/game-data/${name}.tsv`, import.meta.url);
  const [, ...rows] = (await readFile(url, "utf8")).trimEnd().split(/\r?\n/);
  const entries = rows.map((row) => {
    const [id, key] = row.split("\t", 2);
    return [key, Number(id)];
  });
  return Object.freeze(Object.fromEntries(entries));
}

const [tileIds, itemIds, wallIds] = await Promise.all([readIdTable("tiles"), readIdTable("items"), readIdTable("walls")]);

async function readWorldBytes(filename) {
  const file = await open(filename, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  try {
    const info = await file.stat();
    if (!info.isFile()) throw new Error("Expected a regular .wld file");
    if (info.size > maxWorldBytes) throw new Error("World file exceeds 512 MiB");

    const buffer = new ArrayBuffer(info.size);
    const bytes = new Uint8Array(buffer);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      if (bytesRead === 0) throw new Error("World file ended while reading");
      offset += bytesRead;
    }
    return buffer;
  } finally {
    await file.close();
  }
}

/** Read the vanilla data in a .wld file or a candidate directory's world.wld. */
export async function loadWorld(path) {
  if (typeof path !== "string" || path.length === 0) {
    throw new TypeError("Expected a .wld path or candidate directory");
  }
  const filename = (await stat(path)).isDirectory() ? join(path, "world.wld") : path;
  if (extname(filename).toLowerCase() !== ".wld") throw new Error("Expected a .wld file");

  const reader = await new FileReader().loadFile(readWorldBytes, filename);
  let raw;
  try {
    raw = reader.parse();
  } catch (cause) {
    throw new Error(`Invalid .wld file: ${cause.message}`, { cause });
  }

  const { header, worldTiles: { tiles } } = raw;
  const { width, height } = tiles;
  return {
    raw,
    name: header.mapName,
    seed: header.seedText,
    width,
    height,
    spawn: { x: header.spawnTileX, y: header.spawnTileY },
    surface: header.worldSurface,
    rockLayer: header.rockLayer,
    chests: raw.chests.chests,
    signs: raw.signs.signs,
    npcs: raw.NPCs.townNPCs,
    tileEntities: raw.tileEntities.entities,
    tileIds,
    itemIds,
    wallIds,
    getTile: tiles.getTile.bind(tiles),
  };
}
