import { readFileSync } from "node:fs";
import { unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { runAssetWorker } from "./asset-worker.ts";
import { readArtReference } from "./art-tool-files.ts";
import { decodePng, type PngImage } from "./art-png.ts";
import { cropPixels } from "./static-art.ts";

export type ItemStage = {
  slot: PngImage;
  world: PngImage;
  player: PngImage;
  groundY: number;
  hand: [number, number];
};
const parts = [0, 1, 2, 4, 5, 6, 8, 9, 11, 12] as const;
const keys = [
  "Inventory_Back",
  "Cloud_0",
  "Cloud_1",
  "Background_7",
  "Background_8",
  "Background_10",
  "Tiles_2",
  "Player_Hair_1",
  ...parts.map((i) => "Player_0_" + i),
].map((key) => "Images/" + key);

// AOTA mountScroll's source-over blend, on an opaque scene with nearest sampling.
function paint(
  dst: PngImage,
  src: PngImage,
  left: number,
  top: number,
  tint = 0xffffff,
  step = 1,
) {
  for (let y = 0; y * step < src.height; y++) {
    for (let x = 0; x * step < src.width; x++) {
      const dx = x + left,
        dy = y + top;
      if (dx < 0 || dy < 0 || dx >= dst.width || dy >= dst.height) continue;
      const a = 4 * step * (y * src.width + x),
        b = 4 * (dy * dst.width + dx),
        alpha = src.rgba[a + 3] / 255;
      for (let c = 0; c < 3; c++) {
        const color = (src.rgba[a + c] * ((tint >> (16 - c * 8)) & 255)) / 255;
        dst.rgba[b + c] = Math.round(
          color * alpha + dst.rgba[b + c] * (1 - alpha),
        );
      }
    }
  }
}
function render([
  slot,
  cloud,
  small,
  far,
  near,
  forest,
  tiles,
  hair,
  ...body
]: PngImage[]): ItemStage {
  const width = 112,
    height = 80,
    groundY = 63;
  const world = { width, height, rgba: Buffer.alloc(width * height * 4) };
  for (let y = 0; y < height; y++)
    world.rgba.fill(
      Buffer.from([86 + y * 2, 163 + y, 250, 255]),
      y * width * 4,
      (y + 1) * width * 4,
    );
  paint(world, cloud, -12, 4, 0xffffff, 5);
  paint(world, small, 81, 10, 0xffffff, 5);
  paint(world, far, -21, 29, 0xffffff, 6);
  paint(world, near, -42, 40, 0xffffff, 6);
  paint(world, forest, -10, 52, 0xffffff, 5);
  for (let i = 0; i < 7; i++) {
    const x = 18 * (1 + (i % 3));
    paint(world, cropPixels(tiles, [x, 0, 16, 16]), i * 16, groundY);
    paint(world, cropPixels(tiles, [x, 18, 16, 1]), i * 16, groundY + 16);
  }
  const player = { ...world, rgba: Buffer.from(world.rgba) };
  const skin = 0xffc595,
    shirt = 0x53b6ed,
    sleeve = 0xf5e4ce;
  // Composite torso frames are 40x56. Frame 2 is the rear arm, 5 the extended front arm.
  function layer(index: (typeof parts)[number], tint: number, frame = 0) {
    paint(
      player,
      cropPixels(body[parts.indexOf(index)], [frame * 40, 0, 40, 56]),
      27,
      groundY - 54,
      tint,
    );
  }
  layer(4, sleeve, 2);
  layer(5, skin, 2);

  layer(11, 0x473e69);
  layer(12, 0x9c5233);
  layer(6, shirt);
  layer(0, skin);
  layer(1, 0xffffff);
  layer(2, 0x326585);
  paint(player, cropPixels(hair, [0, 0, 40, 56]), 27, groundY - 54, 0xcb673c);
  layer(8, shirt, 5);
  layer(9, skin, 5);
  return { slot, world, player, groundY, hand: [55, 43] };
}

export async function loadItemStage(
  workspace: string,
  mod: string,
  signal?: AbortSignal,
): Promise<ItemStage | undefined> {
  try {
    const { manifest, success } = await runAssetWorker<{
      manifest: string;
      success: number;
    }>(
      { cwd: workspace, params: { action: "batch", source: "vanilla", keys } },
      signal,
    );
    if (
      !manifest ||
      dirname(manifest) !== join(tmpdir(), "terraria-assets-v1") ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.json$/.test(
        basename(manifest),
      )
    )
      throw Error("INVALID_MANIFEST");
    const data = readFileSync(manifest, "utf8");
    await unlink(manifest).catch(() => undefined);
    signal?.throwIfAborted();
    if (success !== keys.length) return;
    const { items } = JSON.parse(data);
    return render(
      keys.map((_, i) =>
        decodePng(readArtReference(workspace, mod, items[i].png)),
      ),
    );
  } catch {
    signal?.throwIfAborted();
    return undefined;
  }
}
