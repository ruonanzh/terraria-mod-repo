import { realpathSync } from "node:fs";
import { decodePng, encodePng, type PngImage } from "./art-png.ts";
import {
  findBoundMod,
  modFile,
  portablePath,
  publishArtOutput,
  readArtReference,
  type ArtToolContext,
} from "./art-tool-files.ts";
import { outlineFrame } from "./art-unfake.ts";
import { itemEffects } from "./item-effects.ts";
import { vanillaSheet } from "./replacement-layout.ts";
import { cropPixels, pixelateFrame } from "./static-art.ts";
import { cut } from "./battle-art.ts";
import { paste } from "./static-pose-tool.ts";
import type { ArtParams } from "./static-art-tool.ts";

type Processing = {
  action: string;
  source: string;
  out: string;
  key?: string;
  outline?: "adaptive" | "uniform";
  crop?: ArtParams["crop"];
  animation?: ArtParams["animation"];
  frames?: number;
  duration?: number;
  strength?: number;
};

type Target = Pick<Awaited<ReturnType<typeof vanillaSheet>>, "image" | "table">;

export async function processSheet(
  input: Omit<Processing, "source" | "out">,
  source: PngImage,
  target?: Target,
  signal?: AbortSignal,
): Promise<PngImage> {
  const table = target?.table;
  if (input.action === "animate") {
    if (
      !target ||
      !table ||
      table.template === "food" ||
      !/^Images\/Item_\d+$/.test(input.key ?? "") ||
      !input.animation ||
      table.cells.length < 2
    )
      throw Error("INVALID_ITEM_ANIMATION");
    if (
      table.cells.some(
        ([, , w, h]) => w !== source.width || h !== source.height,
      )
    )
      throw Error("INVALID_ITEM_FRAME");
    const { frames } = itemEffects(
      source,
      input.animation,
      table.cells.length,
      input.strength,
      undefined,
      true,
    );
    // Start with the original sheet, preserving every pixel outside the samples.
    const result = { ...target.image, rgba: Buffer.from(target.image.rgba) };
    table.cells.forEach((cell, index) => paste(result, cell, frames[index]));
    return result;
  }
  if (input.action !== "pixelate" && input.action !== "outline")
    throw Error("INVALID_ACTION");
  const transform = (image: PngImage) =>
    input.action === "outline"
      ? outlineFrame(image, input.outline)
      : pixelateFrame(image, signal);
  if (!table || !target) return transform(source);
  if (
    target.image.width !== source.width ||
    target.image.height !== source.height
  )
    throw Error("SHEET_SIZE_MISMATCH");
  // Only sample within a cell so adjacent frames cannot influence its borders.
  for (const cell of table.cells) {
    signal?.throwIfAborted();
    paste(source, cell, await transform(cropPixels(source, cell)));
  }
  return source;
}

export async function processReplacement(
  input: Processing,
  ctx: ArtToolContext,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const root = realpathSync.native(ctx.cwd);
  const mod = findBoundMod(ctx, root, {});
  const target = modFile(root, mod, input.out, ".png");
  const vanilla = input.key
    ? await vanillaSheet(root, input.key, signal).catch((error) => {
        if (error instanceof Error && error.message === "INPUT_NOT_FOUND")
          return undefined;
        throw error;
      })
    : undefined;
  if (input.action === "animate" && !vanilla?.table) {
    const { runArtSheet } = await import("./art-sheet.ts");
    const result = await runArtSheet(
      {
        ...input,
        modDir: portablePath(root, mod),
        reference: input.source,
        source: undefined,
        type: "item_sheet",
        delivery: "png",
      },
      ctx,
      signal,
    );
    return { ...result, path: result.output };
  }
  const source = decodePng(readArtReference(root, mod, input.source));
  const sample =
    input.crop && input.action === "animate" ? cut(source, input.crop) : source;
  const processed = await processSheet(input, sample, vanilla, signal);
  const result =
    input.crop && input.action !== "animate"
      ? cut(processed, input.crop)
      : processed;
  signal?.throwIfAborted();
  return { ok: true, path: publishArtOutput(root, target, encodePng(result)) };
}
