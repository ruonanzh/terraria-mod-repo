import records from "../../../docs/game-data/tile-objects.json";
import itemLabels from "../../../docs/game-data/items.tsv";
import tileLabels from "../../../docs/game-data/tiles.tsv";
import wallLabels from "../../../docs/game-data/walls.tsv";

// Each sprite cell is 16 pixels with two pixels of padding in the saved frame.
const frameStep = 18;

function displayItem(item) {
  const id = item.id;
  const [nameEn, nameZh] = itemLabels[id] ?? [null, null];
  return { id, quantity: item.stack ?? 1, prefix: item.prefix ?? 0, nameEn, nameZh };
}

export function indexChests(tiles, chests) {
  const markers = [];
  const chestAt = new Map();
  for (const { position: { x, y }, name = "", items } of chests) {
    if (x < 0 || y < 0 || x >= tiles.width || y >= tiles.height) continue;
    const i = tiles.index(x, y);
    const tileType = tiles.blockId[i];
    const size = records.Chest[tileType];
    if (!size || !tiles.hasBlock(i) || x + size.width > tiles.width || y + size.height > tiles.height) continue;
    const {width, height} = size;
    const frameX = tiles.frameX[i];
    const style = frameX / (width * frameStep);
    if (style < 0 || !Number.isInteger(style) || tiles.frameY[i] !== 0) continue;

    const marker = { x, y, width, height, tileType, style };
    markers.push(marker);
    const chest = {
      ...marker,
      name,
      items: items.flatMap((item, slot) => {
        if (!item) return [];
        return [{ slot, ...displayItem(item) }];
      }),
    };
    for (let dx = 0; dx < width; dx++) {
      for (let dy = 0; dy < height; dy++) {
        const index = tiles.index(x + dx, y + dy);
        if (tiles.hasBlock(index) && tiles.blockId[index] === tileType
          && tiles.frameX[index] === frameX + dx * frameStep && tiles.frameY[index] === dy * frameStep) {
          chestAt.set(index, chest);
        }
      }
    }
  }
  return { markers, chestAt };
}

export function indexEntities(tiles, entities) {
  const result = new Map();
  for (const { type, position: { x, y }, item, itemId } of entities) {
    const record = records.TileEntity[type];
    if (!record || x < 0 || y < 0 || x >= tiles.width || y >= tiles.height) continue;
    const { name, width, height } = record;
    const entity = { name };
    if (item?.id || itemId) entity.item = displayItem(item ?? {id: itemId});
    for (let dx = 0; dx < width && x + dx < tiles.width; dx++)
      for (let dy = 0; dy < height && y + dy < tiles.height; dy++)
        result.set(tiles.index(x + dx, y + dy), entity);
  }
  return result;
}

export function inspectTile({ tiles, chestAt, entityAt }, x, y) {
  const rawTile = tiles.getTile(x, y);
  const index = tiles.index(x, y);
  const entity = entityAt.get(index);
  const type = rawTile.blockId ?? null;
  const wall = rawTile.wallId ?? 0;
  return {
    tile: {
      ...rawTile,
      ...(entity && { entity }),
      active: type !== null,
      type,
      wall,
      liquid: rawTile.liquidAmount ?? 0,
      liquidType: rawTile.liquidType ?? 0,
      tileName: tileLabels[type] ?? null,
      wallName: wallLabels[wall] ?? null,
    },
    chest: chestAt.get(index) ?? null,
  };
}
