import { realpathSync } from "node:fs";
import { previewComparison, type ComparisonInput } from "./art-comparison.ts";
import { previewScene, type SceneInput } from "./art-scene.ts";
import { coordinateGrid, frameRow, imageEdge, imagePair, previewScale, zoomLabel } from "./art-context.ts";
import { frameCells, wrapSheet } from "./art-wrap.ts";
import { processReplacement } from "./art-processing.ts";
import { vanillaKey, vanillaSheet } from "./replacement-layout.ts";
import { decodePng, encodePng } from "./art-png.ts";
import { cropPixels, previewGrid, resizeNearest, type ArtCrop } from "./static-art.ts";
import { markdownPath } from "./asset-worker.ts";
import { runArtSheet } from "./art-sheet.ts";
import { runStaticArtTool, type ArtParams } from "./static-art-tool.ts";
import { toolFailure } from "./mod-artifacts.ts";
import { truncate } from "./tool-output.ts";
import {
  findBoundMod,
  modFile,
  portablePath,
  publishArtOutput,
  readPreviewPng,
  type ArtToolContext,
} from "./art-tool-files.ts";
type Result = Record<string, unknown>;

function binding(ctx: ArtToolContext) {
  const root = realpathSync.native(ctx.cwd);
  const mod = findBoundMod(ctx, root, {});
  return { root, mod, modDir: portablePath(root, mod) };
}

export async function previewArtwork(
  input: (
    | ComparisonInput
    | SceneInput
    | { type: "image"; source: string; key?: string; compareKey?: string; frame?: number; frames?: number; grid?: boolean }
  ) & {
    out?: string;
  },
  ctx: ArtToolContext,
  signal?: AbortSignal,
): Promise<Result> {
  if (input.type !== "image") {
    if (input.out !== undefined) throw Error("INVALID_ACTION");
    switch (input.type) {
      case "wearable":
      case "mount":
      case "furniture":
      case "block":
      case "grass":
      case "wall":
        return previewScene(input, ctx, signal);
      default:
        return previewComparison(input, ctx, signal);
    }
  }
  const { root, bytes, path } = readPreviewPng(ctx, input.source);
  const target =
    input.out === undefined
      ? undefined
      : modFile(root, findBoundMod(ctx, root, {}), input.out, ".png");
  const image = decodePng(bytes);
  const { width, height } = image;
  const compareKey = input.compareKey ?? (input.key ? undefined : vanillaKey(path));
  const layoutKey = compareKey ?? input.key;
  let original;
  if (compareKey) {
    try {
      original = await vanillaSheet(root, compareKey, signal);
    } catch (error) {
      signal?.throwIfAborted();
      if (!(error instanceof Error) || error.message !== "INPUT_NOT_FOUND")
        throw error;
    }
  }
  const comparison = original?.image;
  if (input.frame !== undefined || input.grid) {
    const ref = comparison?.width === width && comparison.height === height ? comparison : undefined;
    let rect: ArtCrop | undefined;
    if (input.frame !== undefined) {
      const cells = (ref && original?.table?.cells) ?? frameCells(path, layoutKey, image);
      const count = cells?.length ?? input.frames;
      if (!count || !Number.isSafeInteger(count) || count < 1 || (!cells && height % count))
        throw Error("FRAME_LAYOUT_REQUIRED: Supply key, compareKey or frames for this sheet.");
      if (!Number.isSafeInteger(input.frame) || input.frame < 0 || input.frame >= count)
        throw Error(`INVALID_FRAME: Choose a frame index from 0 to ${count - 1}.`);
      const stride = height / count;
      rect = cells?.[input.frame] ?? [0, input.frame * stride, width, stride];
    }
    const sample = rect ? cropPixels(image, rect) : image;
    const before = rect && ref ? cropPixels(ref, rect) : ref;
    const grid = previewGrid(sample, before);
    const nativeGrid = input.grid && before ? previewGrid(before) : grid;
    const block = sample.width % 2 === 0 && sample.height % 2 === 0 && nativeGrid.consistentGrid ? 2 : 1;
    const { canvas, scale, ...info } = input.grid
      ? coordinateGrid(sample, block)
      : frameRow(before ? [before, sample] : [sample], imageEdge, imageEdge);
    signal?.throwIfAborted();
    return {
      ok: true, path: target ? publishArtOutput(root, target, bytes) : path,
      ...(target ? {source: path} : {}), width, height, frame: input.frame, rect,
      compareKey: before && compareKey, scale, ...info,
      previewWidth: canvas.width, previewHeight: canvas.height, imagePreview: encodePng(canvas),
      ...grid,
    };
  }
  const grid = previewGrid(image, comparison, original?.table?.cells);
  const wrapped = wrapSheet(path, layoutKey, comparison ? [comparison, image] : [image]);
  let preview;
  if (comparison) {
    preview = {
      ...(wrapped ?? imagePair(comparison, image, true)),
      compareKey,
      comparisonWidth: comparison.width,
      comparisonHeight: comparison.height,
    };
  } else if (wrapped) {
    preview = { ...wrapped, ...(compareKey ? { missingComparison: true } : {}) };
  } else {
    const scale = previewScale(width, height, imageEdge, imageEdge);
    const previewWidth = Math.max(1, Math.round(width * scale));
    const previewHeight = Math.max(1, Math.round(height * scale));
    const imagePreview =
      scale === 1
        ? bytes
        : encodePng(resizeNearest(image, previewWidth, previewHeight));
    preview = {
      scale,
      previewWidth,
      previewHeight,
      imagePreview,
      ...(compareKey ? { missingComparison: true } : {}),
    };
  }
  signal?.throwIfAborted();
  return {
    ok: true,
    path: target ? publishArtOutput(root, target, bytes) : path,
    ...(target ? { source: path } : {}),
    width,
    height,
    ...preview,
    ...grid,
  };
}

export async function processArtwork(
  input: {
    action: string;
    source: string;
    out?: string;
    key?: string;
    outline?: "adaptive" | "uniform";
    crop?: number[];
    mode?: ArtParams["mode"];
    map?: object;
    targetColor?: string;
    gradient?: string[];
    mask?: string;
    animation?: ArtParams["animation"];
    frames?: number;
    duration?: number;
    strength?: number;
  },
  ctx: ArtToolContext,
  signal?: AbortSignal,
): Promise<Result> {
  const { root, mod, modDir } = binding(ctx);
  const {
    action,
    source,
    out,
    crop,
    mode,
    map,
    targetColor,
    gradient,
    mask,
    animation,
    frames,
    duration,
    strength,
  } = input;
  if (!source || !out) throw Error("INVALID_PATH");
  if (crop && crop.length !== 4) throw Error("INVALID_CROP");
  const key = vanillaKey(out, input.key);
  if (
    action === "pixelate" ||
    action === "outline" ||
    (action === "animate" && key)
  )
    return processReplacement(
      { ...input, out, key, crop: crop as ArtParams["crop"] },
      ctx,
      signal,
    );
  const base: ArtParams = {
    action,
    modDir,
    reference: source,
    out,
    type: "static",
    delivery: "png",
    crop: crop as ArtParams["crop"],
  };
  if (action === "recolor") {
    if (
      animation ||
      frames !== undefined ||
      duration !== undefined ||
      strength !== undefined
    )
      throw Error("INVALID_RECOLOR_OPTIONS");
    return runStaticArtTool(
      {
        ...base,
        mode,
        map: map as ArtParams["map"],
        targetColor,
        gradient,
        mask,
      },
      ctx,
      signal,
    );
  }
  if (action !== "animate" || mode || map || targetColor || gradient || mask)
    throw Error("INVALID_ACTION");
  return runArtSheet(
    { ...base, type: "item_sheet", animation, frames, duration, strength },
    ctx,
    signal,
  );
}

function recovery(code: string, d: Result) {
  if (/CANCEL/.test(code))
    return "Stop. Do not retry without a new player request.";
  if (d.ok) return "Review the reported issues before using the output.";
  return "Check the bound project, file paths and action parameters.";
}

export async function artReply(
  out: string | undefined,
  run: () => Promise<Result>,
) {
  let details: Result;
  try {
    details = await run();
  } catch (error) {
    toolFailure(error);
    const code = error instanceof Error ? error.message : "INVALID_ART_INPUT";
    if (
      ![
        "NO_BOUND_MOD",
        "HELPER_READ_ONLY",
        "INPUT_NOT_FOUND",
        "CANCELLED",
      ].includes(code)
    )
      throw error;
    details = { ok: false, code };
  }
  const code = String(details.code ?? "");
  if (
    !details.ok &&
    /^(INVALID_|WRONG_MOD|MASK_SIZE|EMPTY_REFERENCE)/.test(code)
  )
    throw Error(code + ": " + recovery(code, details));
  const status = details.ok
    ? details.warning || details.review
      ? "WARN"
      : "PASS"
    : details.sceneFallback
      ? "PARTIAL"
      : "FAIL";
  const output = details.output ?? details.path;
  const png =
    details.ok && typeof output === "string" && /\.png$/i.test(output);
  const views = details.artPreview as
    { caption: string; image: Buffer }[] | undefined;
  const heading = status === "PASS" && details.gridWarning
    ? "WARN: The original texture uses 2 × 2 pixel blocks.\nThe replacement has inconsistent pixel blocks.\nTry process_2d_asset with action=pixelate."
    : status;
  const lines: string[] = views?.length ? [] : [heading];
  const inline = details.imagePreview;
  delete details.imagePreview;
  delete details.artPreview;
  if (typeof details.sceneFallback === "string") {
    lines.push(details.sceneFallback);
  } else if (Array.isArray(details.groundInfo)) {
    lines.push(...details.groundInfo);
    delete details.groundInfo;
  } else if (Buffer.isBuffer(inline)) {
    const size = `${details.previewWidth} × ${details.previewHeight} px`;
    const source = details.source ?? output;
    const wrap = details.wrap as { count: number; columns: number; unit: string } | undefined;
    if (Array.isArray(details.rect))
      lines.push(`Frame index: ${details.frame}`, `Source rectangle: [${details.rect.join(", ")}]`);
    if (details.logicalGrid) {
      const {columns, rows, block} = details.logicalGrid as { columns: number; rows: number; block: number };
      lines.push(
        `Input only. Logical grid: ${columns} columns × ${rows} rows.`,
        `Each cell represents ${block} × ${block} PNG pixels.`,
        "Coordinates start at (0, 0) in the top left of this frame.",
      );
    } else if (details.rect) {
      if (details.compareKey) lines.push(`Left: Comparison texture (${details.compareKey})`, `Right: ${source}`);
      else lines.push("Image: " + source);
    } else if (details.compareKey)
      lines.push(
        wrap
          ? `Comparison texture: ${details.compareKey}`
          : `${details.stacked ? "Top" : "Left"}: Comparison texture (${details.compareKey})`,
        `${wrap ? "Input" : details.stacked ? "Bottom" : "Right"}: ${source}`,
        `Comparison size: ${details.comparisonWidth} × ${details.comparisonHeight} px`,
      );
    else lines.push("Image: " + source);
    if (!details.rect && !details.logicalGrid) lines.push(`Input size: ${details.width} × ${details.height} px`);
    if (wrap) {
      lines.push("");
      if (details.compareKey) lines.push("Each pair shows the original above the replacement.");
      lines.push(
        "Read from left to right, then top to bottom.",
        `${wrap.count} ${wrap.unit}, ${wrap.columns} per row.`,
        "",
      );
    }
    lines.push(`Preview: ${zoomLabel(Number(details.scale))} nearest-neighbor (${size})`);
    if (wrap) lines.push("The preview is rearranged. Use the original PNG for coordinates.");
    if (details.consistentGrid && !details.rect && !details.logicalGrid)
      lines.push(
        details.compareKey
          ? "Input pixel grid: Consistent 2 × 2"
          : "Pixel grid: Consistent 2 × 2",
      );
    if (out !== undefined) lines.push("Saved original PNG: " + output);
    if (details.missingComparison)
      lines.push(
        "NOTE: Vanilla texture unavailable. Showing the input PNG only.",
      );
  } else if (png) {
    if (typeof details.card === "string") {
      if (details.sceneNote) lines.push(String(details.sceneNote), "");
      lines.push(
        "Share the Art Card for the selected version in chat.",
        "The player can compare the artwork and leave comments.",
        "",
        "[Art Card](" + markdownPath(details.card) + ")",
        "",
      );
      if (typeof details.preview === "string")
        lines.push("[Preview PNG](" + markdownPath(details.preview) + ")", "");
      if (typeof details.animationPreview === "string")
        lines.push("[Animation preview](" + markdownPath(details.animationPreview) + ")", "");
      lines.push("[Finished PNG](" + markdownPath(output) + ")");
    } else {
      lines.push("PNG: " + output);
    }
    if (details.animation) {
      const { frames, ticksPerFrame } = details.animation as {
        frames: number;
        ticksPerFrame: number;
      };
      lines.push("Frames: " + frames, "Ticks per frame: " + ticksPerFrame);
    }
    if (details.warning) lines.push(String(details.warning));
    if (Array.isArray(details.issues)) lines.push(...details.issues);
  } else if (!views?.length) {
    lines[0] += " " + truncate(JSON.stringify(details), 120, 32000);
  }
  let text = lines.join("\n");
  if (
    details.ok &&
    out &&
    typeof output === "string" &&
    output !== out.replaceAll("\\", "/")
  )
    text += "\nNOTE: OUTPUT_CONFLICT. Renamed to " + output + ".";
  if (Array.isArray(details.notes) && details.notes.length)
    text += "\n" + details.notes.join("\n");
  if (status !== "PASS")
    text += "\nNEXT: " + (details.next || recovery(code, details));
  const message = (text: string) => ({ type: "text" as const, text });
  const image = (bytes: Buffer) => ({
    type: "image" as const,
    mimeType: "image/png",
    data: bytes.toString("base64"),
  });
  const content = views?.length
    ? views.flatMap((view, i) => [
        message((i ? "" : heading + "\n") + view.caption),
        image(view.image),
      ])
    : [message(text), ...(Buffer.isBuffer(inline) ? [image(inline)] : [])];
  if (views?.length && text) content.push(message(text));
  return { content, details };
}
