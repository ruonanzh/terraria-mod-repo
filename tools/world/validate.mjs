import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import objects from "../../docs/game-data/tile-objects.json" with { type: "json" };
import { readWld } from "../../vendor/terraria-world-file/codec.mjs";
import { readProject } from "./view-cache.mjs";

// Empty signs can acquire their record in Terraria's Sign.ReadSign.
const furniture = [];
for (const [key, { id, record, styles }] of Object.entries(objects)) {
  if (record?.kind !== "Chest" && record?.kind !== "TileEntity") continue;
  const { width, height } = styles[0];
  const verticalStyles = styles.some((style) => style.frames[0][0][1] > 0);
  furniture[id] = { tile: key.split("/")[1], width, height, verticalStyles, ...record };
}

function complete(tiles, x, y, id, { width, height, verticalStyles }) {
  if (x + width > tiles.width || y + height > tiles.height) return false;
  const origin = tiles.index(x, y);
  const fx = tiles.frameX[origin],
    fy = tiles.frameY[origin];
  // All record-bearing furniture uses an 18-pixel stride. Locked chests
  // can use frames beyond the styles represented by placeable items.
  if (fx < 0 || fy < 0 || fx % (width * 18) || fy % (height * 18)) return false;
  if (fy !== 0 && !verticalStyles) return false;
  for (let dx = 0; dx < width; dx++)
    for (let dy = 0; dy < height; dy++) {
      const i = tiles.index(x + dx, y + dy);
      if (
        !tiles.hasBlock(i) ||
        tiles.blockId[i] !== id ||
        tiles.frameX[i] !== fx + dx * 18 ||
        tiles.frameY[i] !== fy + dy * 18
      )
        return false;
    }
  return true;
}

function missingRecords({ worldTiles: { tiles }, chests, tileEntities }) {
  const key = ({ x, y }) => x + "," + y;
  const storage = new Set(chests.chests.map((c) => key(c.position)));
  const entities = new Map(tileEntities.entities.map((e) => [key(e.position), e.type]));
  const warnings = [];
  for (let i = 0; i < tiles.count; i++) {
    const id = tiles.blockId[i],
      object = furniture[id];
    if (!object || !tiles.hasBlock(i)) continue;
    const x = Math.floor(i / tiles.height),
      y = i % tiles.height;
    if (!complete(tiles, x, y, id, object)) continue;
    const at = key({ x, y });
    const found = object.kind === "Chest" ? storage.has(at) : entities.get(at) === object.type;
    if (!found) warnings.push({ kind: object.kind, tile: object.tile, x, y });
  }
  return warnings;
}

export async function validateWorld(manifestPath) {
  const { target } = await readProject(manifestPath);
  const bytes = await readFile(target);
  const world = await readWld(bytes);
  const {
    header,
    footer,
    worldTiles: { tiles },
  } = world;
  if (!footer.signoff1 || footer.signoff2 !== header.mapName || footer.signoff3 !== header.worldId)
    throw Error("Invalid world footer");
  return {
    name: header.mapName,
    width: tiles.width,
    height: tiles.height,
    spawn: { x: header.spawnTileX, y: header.spawnTileY },
    warnings: missingRecords(world),
    // Installation can match the bytes checked in this invocation, independent of earlier edits.
    hash: createHash("sha256").update(bytes).digest("hex"),
  };
}
