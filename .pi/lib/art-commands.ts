import { createHash } from "node:crypto";
import { readdirSync, realpathSync } from "node:fs";
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  join,
  resolve,
  sep,
} from "node:path";
import { renderArtCard } from "../../tools/art-card/render.ts";
import { decodePng, encodePng } from "./art-png.ts";
import { gridNotes, resizeNearest } from "./static-art.ts";
import { itemCardScenes } from "./art-item-preview.ts";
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
  readArtReference,
  readRequired,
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

function zoomLabel(scale: number) {
  if (scale >= 1) return scale + "×";
  const percent = Math.round(scale * 100);
  return percent === 100 ? "<100%" : percent === 0 ? "<1%" : percent + "%";
}

export async function previewArtwork(
  input: { type: "image"; source: string; out?: string },
  ctx: ArtToolContext,
  signal?: AbortSignal,
): Promise<Result> {
  if (input.type !== "image") throw Error("INVALID_ACTION");
  if (
    typeof input.source !== "string" ||
    extname(input.source).toLowerCase() !== ".png"
  )
    throw Error("INVALID_PATH");
  const root = realpathSync.native(ctx.cwd);
  const mod = () => findBoundMod(ctx, root, {});
  const target =
    input.out === undefined
      ? undefined
      : modFile(root, mod(), input.out, ".png");
  // The workspace and extracted PNG can use different aliases of the same Mac directory.
  const source = input.source.startsWith(resolve(ctx.cwd) + sep)
    ? portablePath(resolve(ctx.cwd), input.source)
    : input.source;
  const bytes = isAbsolute(input.source)
    ? readRequired(
        isAbsolute(source) ? dirname(source) : root,
        resolve(root, source),
      )
    : readArtReference(root, mod, source);
  const image = decodePng(bytes);
  const { width, height } = image;
  const path = isAbsolute(source)
    ? source
    : portablePath(root, resolve(root, source));
  const notes = gridNotes(path, image);
  const fit = 1600 / Math.max(width, height);
  const scale =
    fit < 1
      ? fit
      : Math.min(Math.floor(fit), Math.ceil(256 / Math.min(width, height)));
  const previewWidth = Math.max(1, Math.round(width * scale));
  const previewHeight = Math.max(1, Math.round(height * scale));
  const imagePreview =
    scale === 1
      ? bytes
      : encodePng(resizeNearest(image, previewWidth, previewHeight));
  signal?.throwIfAborted();
  return {
    ok: true,
    path: target ? publishArtOutput(root, target, bytes) : path,
    ...(target ? { source: path } : {}),
    width,
    height,
    scale,
    previewWidth,
    previewHeight,
    notes,
    imagePreview,
  };
}

export async function processArtwork(
  input: {
    action: string;
    source: string;
    out?: string;
    preview?: "item";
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
  if (action === "preview") {
    if (input.preview !== "item") throw Error("INVALID_PREVIEW");
    if (
      Object.entries(input).some(
        ([key, value]) =>
          value !== undefined && !["action", "source", "preview"].includes(key),
      )
    )
      throw Error("INVALID_ACTION");
    signal?.throwIfAborted();
    const path = modFile(root, mod, source, ".png");
    const bytes = readRequired(root, path);
    const image = decodePng(bytes);
    const scenes = await itemCardScenes(
      root,
      mod,
      {
        action,
        modDir,
        reference: source,
        type: "static",
        itemPreview: {},
      },
      image,
      image,
      signal,
    );
    signal?.throwIfAborted();
    const name = basename(path, extname(path));
    const html = renderArtCard(name, undefined, bytes, 4, undefined, scenes);
    const card = publishArtOutput(
      root,
      join(mod, ".preview", name + ".modpage.html"),
      Buffer.from(html),
    );
    return { ok: true, path: portablePath(root, path), card };
  }
  if (!source || !out) throw Error("INVALID_PATH");
  if (crop && crop.length !== 4) throw Error("INVALID_CROP");
  const base: ArtParams = {
    action,
    modDir,
    reference: source,
    out,
    type: "static",
    delivery: input.preview ?? "png",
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
    if (input.preview !== undefined)
      throw Error(
        "INVALID_PREVIEW: Use preview=item for image generation or finishing.",
      );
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
    : details.raw || code === "VIDEO_TASK_PENDING"
      ? "PARTIAL"
      : "FAIL";
  const output = details.output ?? details.path;
  const png =
    details.ok && typeof output === "string" && /\.png$/i.test(output);
  const lines = [status];
  const inline = details.imagePreview;
  delete details.imagePreview;
  if (Buffer.isBuffer(inline)) {
    const size = `${details.previewWidth} × ${details.previewHeight} px`;
    lines.push(
      "Image: " + (details.source ?? output),
      `Original size: ${details.width} × ${details.height} px`,
      `Preview: ${zoomLabel(Number(details.scale))} nearest-neighbor (${size})`,
    );
    if (Array.isArray(details.notes) && !details.notes.length)
      lines.push("Pixel grid: Consistent 2 × 2");
    if (out !== undefined) lines.push("Saved original PNG: " + output);
  } else if (png) {
    if (typeof details.card === "string") {
      lines.push(
        "[Art Card](" + markdownPath(details.card) + ")",
        "",
        "[Finished PNG](" + markdownPath(output) + ")",
      );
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
  } else {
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
  return {
    content: [
      { type: "text" as const, text },
      ...(Buffer.isBuffer(inline)
        ? [
            {
              type: "image" as const,
              mimeType: "image/png",
              data: inline.toString("base64"),
            },
          ]
        : []),
    ],
    details,
  };
}
