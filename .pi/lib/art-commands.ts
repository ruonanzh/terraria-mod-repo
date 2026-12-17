import { createHash } from "node:crypto";
import { readdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { runArtGeneration } from "./art-generation.ts";
import { runArtSheet } from "./art-sheet.ts";
import { runStaticArtTool, type ArtParams } from "./static-art-tool.ts";
import { toolFailure } from "./mod-artifacts.ts";
import { previewMarkdown } from "./asset-worker.ts";
import { truncate } from "./tool-output.ts";
import {
  checkedPath,
  findBoundMod,
  modFile,
  portablePath,
  readChecked,
  readRequired,
  type ArtSettingsSource,
  type ArtToolContext,
} from "./art-tool-files.ts";

type Command = Partial<ArtParams> & { action: string };
type Result = Record<string, unknown>;

function binding(ctx: ArtToolContext) {
  const root = realpathSync.native(ctx.cwd);
  const mod = findBoundMod(ctx, root, {});
  return { root, mod, modDir: portablePath(root, mod) };
}

export async function processArtwork(
  input: {
    action: string;
    source: string;
    out: string;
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
  const { modDir } = binding(ctx);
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
  const base: ArtParams = {
    action,
    modDir,
    reference: source,
    out,
    type: "static",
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
    return runArtGeneration(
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
  if (d.ok)
    return "Review the preview and reported issues before using the output.";
  if (d.raw)
    return "Use action=finish with the saved raw PNG and matching reference. Do not regenerate.";
  if (/ARK|VIDEO|OUTPUT_BUSY|OUTPUT_EXISTS|GENERATION/.test(code))
    return "Check provider setup and the saved request or task status. Do not resubmit.";
  return "Check the bound project, file paths and action parameters.";
}

export async function artReply(
  ctx: ArtToolContext,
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
  let text = status + " " + truncate(JSON.stringify(details), 120, 32000);
  const output = details.output ?? details.path;
  if (
    details.ok &&
    out &&
    typeof output === "string" &&
    output !== out.replaceAll("\\", "/")
  )
    text += "\nNOTE: OUTPUT_CONFLICT. Renamed to " + output + ".";
  if (status !== "PASS")
    text += "\nNEXT: " + (details.next || recovery(code, details));
  const preview = details.preview;
  if (typeof preview === "string" && /\.png$/i.test(preview)) {
    const bytes = readRequired(ctx.cwd, join(ctx.cwd, preview));
    return {
      content: [
        { type: "text" as const, text: text + "\n" + previewMarkdown(preview) },
        {
          type: "image" as const,
          mimeType: "image/png",
          data: bytes.toString("base64"),
        },
      ],
      details,
    };
  }
  return { content: [{ type: "text" as const, text }], details };
}
