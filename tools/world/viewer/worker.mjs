import { FileReader } from "../../../vendor/terraria-world-file/index.mjs";
import LAYERS from "../../../vendor/tedit-web/dbs/LAYERS.js";
import { renderRect } from "../../../vendor/tedit-web/rendering/worldRenderer.js";
import { createDraft } from "./draft.mjs";
import { materials, rules } from "./materials.mjs";
import { indexChests, inspectTile, indexEntities } from "./query.mjs";

const visible = {
  [LAYERS.BACKGROUND]: true,
  [LAYERS.WALLS]: true,
  [LAYERS.WALLPAINT]: true,
  [LAYERS.TILES]: true,
  [LAYERS.TILEPAINT]: true,
  [LAYERS.LIQUIDS]: true,
  [LAYERS.WIRES]: false,
};

let world = null;

function render(rect) {
  return renderRect(world, visible, rect);
}

self.addEventListener("message", async ({ data }) => {
  const inspecting = data?.type === "inspect";
  const editing = data?.type === "edit";
  const query = inspecting ? { type: "inspect", id: data.id, x: data.x, y: data.y } :
    editing ? { type: "edit", id: data.id, action: data.action } : {};
  try {
    if (inspecting) {
      if (!world) throw new Error("Load a world before inspecting tiles");
      self.postMessage({ ...query, ...inspectTile(world, data.x, data.y) });
      return;
    }
    if (editing) {
      if (!world) throw new Error("Load a world before editing tiles");
      const { rects, ...result } = world.edit(data.action, data.operation);
      const patches = rects.map((rect) => ({ ...rect, pixels: render(rect) }));
      const reply = { ...query, ...result };
      if (patches.length === 1) reply.patch = patches[0];
      if (patches.length > 1) reply.patches = patches;
      self.postMessage(reply, patches.map(({ pixels }) => pixels));
      return;
    }
    world = null;
    if (!(data?.bytes instanceof ArrayBuffer)) throw new Error("Expected world file bytes");
    const reader = await new FileReader().loadBuffer(data.bytes);
    const { header, worldTiles: { tiles }, chests: { chests }, tileEntities: { entities } } = reader.parse();
    const { width, height } = tiles;
    const spawn = { x: header.spawnTileX, y: header.spawnTileY };
    if (spawn.x < 0 || spawn.x >= width || spawn.y < 0 || spawn.y >= height) {
      throw new RangeError("World spawn is out of bounds");
    }
    if (!Number.isFinite(header.worldSurface) || !Number.isFinite(header.rockLayer)) {
      throw new RangeError("Invalid world layer depth");
    }
    const { markers, chestAt } = indexChests(tiles, chests);
    const entityAt = indexEntities(tiles, entities);
    world = { header, tiles, chestAt, entityAt, edit: createDraft(tiles, rules) };
    const pixels = render({ x: 0, y: 0, width, height });
    self.postMessage({ width, height, spawn, name: header.mapName, seed: header.seedText, pixels, chests: markers, materials }, [pixels]);
  } catch (error) {
    self.postMessage({ ...query, error: error instanceof Error ? error.message : String(error) });
  }
});
