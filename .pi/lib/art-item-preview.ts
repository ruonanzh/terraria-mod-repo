import { decodePng, type PngImage } from "./art-png.ts";
import { composeItemScenes } from "./item-scenes.ts";
import { loadItemStage } from "./item-stage.ts";
import type { ArtParams } from "./static-art-tool.ts";

type Table = Parameters<typeof composeItemScenes>[4];

export function validateItemPreview(
  p: ArtParams,
  width: number,
  height: number,
  table?: Table,
) {
  const options = p.itemPreview;
  if (options === undefined) return;
  if (
    (table
      ? p.type !== "item_sheet"
      : p.type !== "static" || p.sheet !== undefined) ||
    p.video ||
    !options ||
    typeof options !== "object" ||
    Array.isArray(options) ||
    Object.keys(options).some((key) => key !== "held" && key !== "grip") ||
    (options.held !== undefined && typeof options.held !== "boolean") ||
    (options.grip !== undefined &&
      (!Array.isArray(options.grip) ||
        options.grip.length !== 2 ||
        ![width, height].every((limit, i) => {
          const n = options.grip![i];
          return Number.isSafeInteger(n) && n >= 0 && n < limit;
        })))
  )
    throw Error(
      "INVALID_ITEM_PREVIEW: Use a boolean held flag and a grip within the sampled item frame.",
    );
}

export async function itemCardScenes(
  workspace: string,
  mod: string,
  p: ArtParams,
  original: Buffer | PngImage,
  finished: Buffer | PngImage,
  signal?: AbortSignal,
  table?: Table,
) {
  if (!p.itemPreview && !(table && p.type === "item_sheet")) return;
  const stage = await loadItemStage(workspace, mod, signal);
  signal?.throwIfAborted();
  if (!stage) return null;
  try {
    return composeItemScenes(
      stage,
      Buffer.isBuffer(original) ? decodePng(original) : original,
      Buffer.isBuffer(finished) ? decodePng(finished) : finished,
      { held: table?.template === "food" ? true : undefined, ...p.itemPreview },
      table,
    );
  } catch (error) {
    if (error instanceof Error && error.message === "STATE_PREVIEW_TOO_LARGE")
      return undefined;
    throw error;
  }
}
