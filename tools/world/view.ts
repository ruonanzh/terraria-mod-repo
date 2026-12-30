import { encodePng, type PngImage } from "../../.pi/lib/art-png.ts";
import { modFile, publishArtOutput } from "../../.pi/lib/art-tool-files.ts";
import { worldPaths } from "./paths.ts";
import LAYERS from "../../vendor/tedit-web/dbs/LAYERS.js";
import { renderRect } from "../../vendor/tedit-web/rendering/worldRenderer.js";
import { open } from "./edit.mjs";

// Match the World Editor worker’s default map layers.
const mapLayers = {
  [LAYERS.BACKGROUND]: true,
  [LAYERS.WALLS]: true,
  [LAYERS.WALLPAINT]: true,
  [LAYERS.TILES]: true,
  [LAYERS.TILEPAINT]: true,
  [LAYERS.LIQUIDS]: true,
  [LAYERS.WIRES]: false,
};

const maxImageEdge = 1600;
const chatEdge = 1024;

type WorldData = Awaited<ReturnType<typeof open>>["wld"];

interface Region {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

interface WorldViewArgs extends Region {
  world: string;
  mode?: "map" | "texture";
  fullBright?: boolean;
}

function centeredAxis(center: number, size: number, limit: number) {
  const length = Math.min(size, limit);
  return { start: Math.max(0, Math.min(center - Math.floor(length / 2), limit - length)), length };
}

function boundsFor(wld: WorldData, args: Region, texture = false) {
  const { width = texture ? 100 : 600, height = texture ? 60 : 360 } = args;
  let { x, y } = args;
  const whole = x === undefined && y === undefined;
  if (!texture && whole && (args.width !== undefined || args.height !== undefined)) {
    throw new Error("Dimensions require center coordinates");
  }
  if (!whole && (x === undefined || y === undefined || !Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0)) {
    throw new Error("Expected paired nonnegative integer center coordinates");
  }
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
    throw new Error("Expected positive integer view dimensions");
  }

  const { header, worldTiles: { tiles } } = wld;
  if (!Number.isFinite(header.worldSurface) || !Number.isFinite(header.rockLayer)) {
    throw new Error("Invalid world layer depth");
  }

  if (texture && whole) {
    x = header.spawnTileX;
    y = header.spawnTileY;
  }
  const rect = { x: 0, y: 0, width: tiles.width, height: tiles.height };
  if (x !== undefined && y !== undefined) {
    if (x >= tiles.width || y >= tiles.height) throw new Error("Center coordinates are out of world bounds");
    const horizontal = centeredAxis(x, width, tiles.width);
    const vertical = centeredAxis(y, height, tiles.height);
    Object.assign(rect, { x: horizontal.start, y: vertical.start, width: horizontal.length, height: vertical.length });
  }
  return rect;
}

function mapImage(wld: WorldData, args: Region) {
  const { header, worldTiles: { tiles } } = wld;
  const rect = boundsFor(wld, args);
  const whole = args.x === undefined;
  const scale = Math.min(whole ? 1 : 2, maxImageEdge / Math.max(rect.width, rect.height));
  const imageWidth = Math.max(1, Math.round(rect.width * scale));
  const imageHeight = Math.max(1, Math.round(rect.height * scale));
  const rgba = new Uint32Array(imageWidth * imageHeight);
  const columns = Array.from({ length: imageWidth }, (_, col) => Math.floor((col + 0.5) * rect.width / imageWidth));
  let previousY = -1;
  let row = new Uint32Array(0);
  for (let dy = 0; dy < imageHeight; dy++) {
    const tileY = rect.y + Math.floor((dy + 0.5) * rect.height / imageHeight);
    if (tileY !== previousY) {
      row = new Uint32Array(renderRect({ header, tiles }, mapLayers, { ...rect, y: tileY, height: 1 }));
      previousY = tileY;
    }
    for (let dx = 0; dx < imageWidth; dx++) rgba[dy * imageWidth + dx] = row[columns[dx]];
  }
  const image = { width: imageWidth, height: imageHeight, rgba: Buffer.from(rgba.buffer) };
  return { ...rect, image };
}

// Candidates have no manifest yet. Use the same renderer as selected worlds.
export function renderMap(wld: WorldData, args: Region = {}) {
  const { image, ...bounds } = mapImage(wld, args);
  return { ...bounds, png: encodePng(image) };
}

async function renderWorld(context: ReturnType<typeof worldPaths>, args: WorldViewArgs, textureEdge: number) {
  const { wld } = await open(context.file);
  if (args.mode !== "texture") return mapImage(wld, args);
  const rect = boundsFor(wld, args, true);
  const { renderTexture } = await import("./texture/render.mjs");
  return { ...rect, ...renderTexture(context.workspace, wld, rect, textureEdge, args.fullBright) };
}

// Direct script users retain the original bounded PNG.
export async function viewWorld(root: string, args: WorldViewArgs) {
  const { image, ...bounds } = await renderWorld(worldPaths(args.world, root), args, maxImageEdge);
  return { ...bounds, png: encodePng(image) };
}

// Average groups of source pixels to retain small details in the thumbnail.
function thumbnail(image: PngImage): PngImage {
  const { width: w, height: h, rgba: src } = image;
  const scale = chatEdge / Math.max(w, h);
  if (scale >= 1) return image;
  const width = Math.max(1, Math.round(w * scale));
  const height = Math.max(1, Math.round(h * scale));
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    const top = Math.floor(y * h / height), bottom = Math.floor((y + 1) * h / height);
    for (let x = 0; x < width; x++) {
      const left = Math.floor(x * w / width), right = Math.floor((x + 1) * w / width);
      let r = 0, g = 0, b = 0, a = 0;
      for (let row = top; row < bottom; row++) {
        for (let i = (row * w + left) * 4; i < (row * w + right) * 4; i += 4) {
          r += src[i]; g += src[i + 1]; b += src[i + 2]; a += src[i + 3];
        }
      }
      const count = (right - left) * (bottom - top);
      const offset = (y * width + x) * 4;
      rgba[offset] = Math.round(r / count);
      rgba[offset + 1] = Math.round(g / count);
      rgba[offset + 2] = Math.round(b / count);
      rgba[offset + 3] = Math.round(a / count);
    }
  }
  return { width, height, rgba };
}

// Keep full-size bytes in the isolated render process, outside the chat transport.
export async function worldPreview(root: string, args: WorldViewArgs & { out?: string }) {
  const context = worldPaths(args.world, root);
  const { workspace, root: project } = context;
  const target = args.out === undefined ? undefined : modFile(workspace, project, args.out, ".png");
  const { image, ...bounds } = await renderWorld(context, args, target ? Infinity : maxImageEdge);
  const preview = thumbnail(image);
  const png = encodePng(preview);
  const output = target && publishArtOutput(workspace, target, preview === image ? png : encodePng(image));
  return {
    ...bounds, png, output,
    saved: output ? { width: image.width, height: image.height } : undefined,
    chat: { width: preview.width, height: preview.height },
  };
}
