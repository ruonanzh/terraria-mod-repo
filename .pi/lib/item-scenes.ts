import type { layout, State } from "./art-layout.ts";
import {
  encodeApng,
  encodePng,
  MAX_IMAGE_PIXELS,
  type PngImage,
} from "./art-png.ts";
import type { ItemStage } from "./item-stage.ts";
import { type ArtCrop, validCrop } from "./static-art.ts";

export type ItemPreview = { held?: boolean; grip?: [number, number] };
export type ScenePair = {
  original: Buffer;
  finished: Buffer;
  strip?: { original: Buffer; finished: Buffer };
};
export type ItemScenes = {
  slot: ScenePair;
  world: ScenePair;
  plate?: ScenePair;
  right?: ScenePair;
  left?: ScenePair;
  held: "shown" | "hidden" | "pending";
  clipped: boolean;
};
type Table = ReturnType<typeof layout> & {
  template?: string;
  staticOriginal?: boolean;
  sceneStrip?: boolean;
};
type View = "inventory" | "world" | "held" | "plate";

// AOTA's mountScroll with source-over extended to translucent backgrounds.
function overlay(dst: Buffer, d: number, src: Buffer, i: number) {
  const a = src[i + 3];
  if (a === 255 || !dst[d + 3]) {
    src.copy(dst, d, i, i + 4);
    return;
  }
  const under = (dst[d + 3] * (255 - a)) / 255;
  for (let c = 0; c < 3; c++)
    dst[d + c] = Math.round(
      (src[i + c] * a + dst[d + c] * under) / (a + under),
    );
  dst[d + 3] = Math.round(a + under);
}

// Bind the whole held loop to one palm point so motion survives playback.
function defaultGrip(source: PngImage, cells: ArtCrop[]): [number, number] {
  let left = Infinity,
    top = Infinity,
    right = -1,
    bottom = -1;
  for (const [sx, sy, w, h] of cells) {
    for (let y = 0; y < h; y++) {
      let i = 4 * ((sy + y) * source.width + sx) + 3;
      for (let x = 0; x < w; x++, i += 4) {
        if (!source.rgba[i]) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
  }
  if (right < 0)
    return [Math.floor(cells[0][2] / 2), Math.floor(cells[0][3] / 2)];
  return [Math.min(left + 2, right), top + Math.round((bottom - top) * 0.6)];
}

function sceneBase(stage: ItemStage, view: View) {
  if (view === "inventory") return stage.slot;
  if (view === "held") return stage.player;
  if (view === "plate" && stage.platter) return stage.platter;
  return stage.world;
}

function mount(
  stage: ItemStage,
  view: View,
  source: PngImage,
  cell: ArtCrop,
  grip?: [number, number],
  mirror = false,
) {
  const base = sceneBase(stage, view);
  const { width, height } = base;
  const rgba = Buffer.from(base.rgba);
  const [sx, sy, w, h] = cell;
  const scale = view === "inventory" ? Math.min(1, 32 / Math.max(w, h)) : 1;
  const dw = Math.max(1, Math.round(w * scale)),
    dh = Math.max(1, Math.round(h * scale));
  let x0 = Math.floor((width - dw) / 2),
    y0 = Math.floor((height - dh) / 2);
  if (view === "world") y0 = stage.groundY - dh;
  if (view === "plate") y0 = stage.groundY + 2 - dh;
  if (view === "held" && grip) {
    const [gx, gy] = grip;
    if (
      !Number.isInteger(gx) ||
      !Number.isInteger(gy) ||
      gx < 0 ||
      gx >= w ||
      gy < 0 ||
      gy >= h
    )
      throw Error("INVALID_ITEM_GRIP");
    x0 = stage.hand[0] - gx;
    y0 = stage.hand[1] - gy;
  }
  let clipped = false;
  for (let y = 0; y < dh; y++) {
    const row = (sy + Math.floor(((y + 0.5) * h) / dh)) * source.width;
    for (let x = 0; x < dw; x++) {
      const i = 4 * (row + sx + Math.floor(((x + 0.5) * w) / dw));
      if (!source.rgba[i + 3]) continue;
      const dx = x0 + x,
        dy = y0 + y;
      if (dx < 0 || dy < 0 || dx >= width || dy >= height) {
        clipped = true;
        continue;
      }
      overlay(rgba, 4 * (dy * width + dx), source.rgba, i);
    }
  }
  // Reflect the entire scene so both the hand and the grip stay aligned.
  if (mirror) {
    for (let y = 0; y < height; y++)
      for (let x = 0; x < Math.floor(width / 2); x++) {
        const l = 4 * (y * width + x),
          r = 4 * (y * width + width - 1 - x);
        const tmp = rgba.readUInt32BE(l);
        rgba.copy(rgba, l, r, r + 4);
        rgba.writeUInt32BE(tmp, r);
      }
  }
  return { image: { width, height, rgba }, clipped };
}

export function composeItemScenes(
  stage: ItemStage,
  original: PngImage,
  finished: PngImage,
  options: ItemPreview,
  table?: Table,
): ItemScenes {
  let clipped = false,
    pixels = 0;
  const grips = new Map<PngImage, [number, number]>();
  const inventory = table?.states.find((s) => s.name === "inventory");
  function pair(view: View, mirror = false): ScenePair {
    const state: State = table?.states.find((s) => s.name === view) ??
      inventory ?? { name: view, frames: [0] };
    const rate = state.threshold ? 60 : state.fps;
    const ticks = state.threshold
      ? Math.ceil(state.threshold / (state.counterStep ?? 1))
      : 1;
    const strips = table?.sceneStrip && table.cells.length > 1;
    function render(source: PngImage) {
      const staticOriginal = table?.staticOriginal && source === original;
      const indices = strips
        ? table.cells.map((_, i) => i)
        : staticOriginal
          ? [0]
          : rate
            ? state.frames
            : state.frames.slice(0, 1);
      const cells = indices.map((index) => {
        const cell: [number, number, number, number] =
          table && !staticOriginal
            ? [...table.cells[index]]
            : [0, 0, source.width, source.height];
        if (
          table?.template === "food" &&
          (view === "inventory" || view === "world") &&
          cell[3] === table.step[1]
        )
          cell[3] -= 2;
        if (!validCrop(cell, [source.width, source.height]))
          throw Error("INVALID_ITEM_FRAME");
        const base = sceneBase(stage, view);
        pixels += base.width * base.height + cell[2] * cell[3];
        if (pixels > MAX_IMAGE_PIXELS) throw Error("STATE_PREVIEW_TOO_LARGE");
        return cell;
      });
      if (view === "held" && !options.grip && !grips.has(source))
        grips.set(source, defaultGrip(source, cells));
      function frame(cell: ArtCrop) {
        let grip = options.grip;
        if (staticOriginal && grip && table) {
          const x = grip[0] - (table.cells[0][2] - source.width) / 2,
            y = grip[1] - (table.cells[0][3] - source.height) / 2;
          grip =
            x >= 0 && x < source.width && y >= 0 && y < source.height
              ? [x, y]
              : defaultGrip(source, cells);
        }
        const auto = grips.get(source);
        if (auto)
          grip = [
            Math.min(auto[0], cell[2] - 1),
            Math.min(auto[1], cell[3] - 1),
          ];
        const result = mount(stage, view, source, cell, grip, mirror);
        clipped ||= result.clipped;
        return result.image;
      }
      if (strips) {
        // The card plays both scenes from the same cell index, including repeated poses.
        const images = cells.map(frame);
        const first = images[0];
        const strip = encodePng({
          width: first.width,
          height: first.height * images.length,
          rgba: Buffer.concat(images.map((image) => image.rgba)),
        });
        return { png: encodePng(first), strip };
      }
      if (!rate || cells.length === 1)
        return { png: encodePng(frame(cells[0])) };
      return {
        png: encodeApng(
          cells.map((cell) => ({
            image: frame(cell),
            delay: [ticks, rate] as const,
          })),
          true,
        ),
      };
    }
    const before = render(original);
    const after = original === finished ? before : render(finished);
    return {
      original: before.png,
      finished: after.png,
      ...(before.strip &&
        after.strip && {
          strip: { original: before.strip, finished: after.strip },
        }),
    };
  }
  const slot = pair("inventory"),
    world = pair("world");
  const held =
    options.held === undefined ? "pending" : options.held ? "shown" : "hidden";
  const hands = options.held
    ? { right: pair("held"), left: pair("held", true) }
    : {};
  const plate =
    table?.template === "food" && stage.platter ? pair("plate") : undefined;
  return { slot, world, ...hands, plate, held, clipped };
}
