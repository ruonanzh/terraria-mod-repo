import { createHash } from "node:crypto";
import { readdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { previewComparison, type ComparisonInput } from "./art-comparison.ts";
import { previewScene, type SceneInput } from "./art-scene.ts";
import { imageEdge, imagePair, previewScale, zoomLabel } from "./art-context.ts";
import { wrapSheet } from "./art-wrap.ts";
import { processReplacement } from "./art-processing.ts";
import { vanillaImage, vanillaKey } from "./replacement-layout.ts";
import { decodePng, encodePng } from "./art-png.ts";
import { gridNotes, resizeNearest } from "./static-art.ts";
import { markdownPath } from "./asset-worker.ts";
import { runArtGeneration } from "./art-generation.ts";
import { runArtSheet } from "./art-sheet.ts";
import { runStaticArtTool, type ArtParams } from "./static-art-tool.ts";
import { toolFailure } from "./mod-artifacts.ts";
import { truncate } from "./tool-output.ts";
import {
  checkedPath,
  findBoundMod,
  modFile,
  portablePath,
  publishArtOutput,
  readPreviewPng,
  readChecked,
  type ArtSettingsSource,
  type ArtToolContext,
} from "./art-tool-files.ts";

type Command = Partial<ArtParams> & { action: string; preview?: "item" };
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
    | { type: "image"; source: string; compareKey?: string }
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
  const notes = gridNotes(path, image);
  const compareKey = vanillaKey(path, input.compareKey);
  let comparison;
  if (compareKey) {
    try {
      comparison = (await vanillaImage(root, compareKey, signal)).image;
    } catch (error) {
      signal?.throwIfAborted();
      if (!(error instanceof Error) || error.message !== "INPUT_NOT_FOUND")
        throw error;
    }
  }
  const wrapped = wrapSheet(path, compareKey, comparison ? [comparison, image] : [image]);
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
    notes,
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

// Search only jobs belonging to this mod, including those saved under legacy names.
function videoJob(root: string, mod: string, id: string | undefined) {
  const dir = join(mod, ".preview");
  if (!id || !checkedPath(root, dir, "directory")) throw Error("INVALID_TASK");
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (
      !entry.isDirectory() ||
      !/^video-[A-Za-z0-9_-]{1,100}$/.test(entry.name)
    )
      continue;
    const file = join(dir, entry.name, "task-id.txt");
    if (readChecked(root, file, 160)?.toString() === id)
      return entry.name.slice(6);
  }
  throw Error("INVALID_TASK");
}

export async function generateArtwork(
  input: Command,
  ctx: ArtToolContext,
  pi: ArtSettingsSource,
  signal?: AbortSignal,
): Promise<Result> {
  const { root, mod, modDir } = binding(ctx);
  const {
    type,
    action,
    out,
    source,
    reference,
    prompt,
    block,
    palette,
    size,
    playerRef,
    chromaKey,
    taskId,
    frames,
  } = input;
  if (type === "video") {
    if (input.preview !== undefined) throw Error("INVALID_PREVIEW");
    const submit = action === "generate";
    if (
      !["generate", "resume", "finish"].includes(action) ||
      (submit && (!reference || taskId)) ||
      size ||
      playerRef ||
      chromaKey ||
      source ||
      (frames && action !== "finish")
    )
      throw Error("INVALID_VIDEO_OPTIONS");
    const target =
      out === undefined ? undefined : modFile(root, mod, out, ".mp4");
    if (target) checkedPath(root, target, "file");
    if (submit && !target) throw Error("INVALID_PATH");
    const name = submit
      ? createHash("sha256").update(target!).digest("hex")
      : videoJob(root, mod, taskId);
    const result = await runArtGeneration(
      {
        action: submit ? "generate" : "process",
        video: submit ? "submit" : action === "resume" ? "resume" : "process",
        modDir,
        type: "video",
        reference: reference ?? "",
        source: reference,
        block,
        prompt,
        palette,
        name,
        frames,
        taskId,
        videoOut: target,
      },
      ctx,
      pi,
      signal,
    );
    delete result.preview;
    return result;
  }
  if (type !== "image" || taskId || frames) throw Error("INVALID_ACTION");
  if (action === "generate") {
    if (!reference || !out || source) throw Error("INVALID_PATH");
    return runArtGeneration(
      {
        modDir,
        action,
        type,
        reference,
        delivery: input.preview ?? "png",
        out,
        block,
        palette,
        size,
        prompt,
        playerRef,
      },
      ctx,
      pi,
      signal,
    );
  }
  if (action !== "finish" || !source) throw Error("INVALID_ACTION");
  const job = dirname(modFile(root, mod, source, ".png"));
  const original = reference ?? portablePath(root, join(job, "original.png"));
  return runStaticArtTool(
    {
      modDir,
      action: "process",
      type: "static",
      reference: original,
      delivery: input.preview ?? "png",
      source,
      out,
      block,
      palette,
      chromaKey,
      size,
    },
    ctx,
    signal,
  );
}

function recovery(code: string, d: Result) {
  if (code === "VIDEO_TASK_PENDING" || code === "VIDEO_RESUME_REQUIRED")
    return "Use generate_2d_asset with action=resume and the saved task ID. Do not submit again.";
  if (code === "VIDEO_SUBMIT_UNCERTAIN")
    return "Check provider task history. Do not submit again.";
  if (/CANCEL|NOT_CONFIRMED/.test(code))
    return "Stop. Do not retry without a new player request.";
  if (d.ok) return "Review the reported issues before using the output.";
  if (d.raw)
    return "Use action=finish with the saved raw PNG and matching reference. Do not regenerate.";
  if (/ARK|VIDEO|OUTPUT_BUSY|OUTPUT_EXISTS|GENERATION/.test(code))
    return "Check provider setup and the saved request or task status. Do not resubmit.";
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
    !details.raw &&
    /^(INVALID_|WRONG_MOD|MASK_SIZE|EMPTY_REFERENCE)/.test(code)
  )
    throw Error(code + ": " + recovery(code, details));
  const status = details.ok
    ? details.warning || details.review
      ? "WARN"
      : "PASS"
    : details.sceneFallback || details.raw || code === "VIDEO_TASK_PENDING"
      ? "PARTIAL"
      : "FAIL";
  const output = details.output ?? details.path;
  const png =
    details.ok && typeof output === "string" && /\.png$/i.test(output);
  const views = details.artPreview as
    { caption: string; image: Buffer }[] | undefined;
  const lines: string[] = views?.length ? [] : [status];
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
    if (details.compareKey)
      lines.push(
        wrap
          ? `Comparison texture: ${details.compareKey}`
          : `${details.stacked ? "Top" : "Left"}: Comparison texture (${details.compareKey})`,
        `${wrap ? "Input" : details.stacked ? "Bottom" : "Right"}: ${source}`,
        `Comparison size: ${details.comparisonWidth} × ${details.comparisonHeight} px`,
      );
    else lines.push("Image: " + source);
    lines.push(`Input size: ${details.width} × ${details.height} px`);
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
    if (Array.isArray(details.notes) && !details.notes.length)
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
      lines.push("[Finished PNG](" + markdownPath(output) + ")");
    } else {
      lines.push("PNG: " + output);
    }
    if (details.raw) lines.push("Raw PNG: " + details.raw);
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
        message((i ? "" : status + "\n") + view.caption),
        image(view.image),
      ])
    : [message(text), ...(Buffer.isBuffer(inline) ? [image(inline)] : [])];
  if (views?.length && text) content.push(message(text));
  return { content, details };
}
