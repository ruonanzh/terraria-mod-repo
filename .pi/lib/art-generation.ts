import { realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { toolFailure } from "./mod-artifacts.ts";
import { Type } from "typebox";
import type { ArtParams } from "./static-art-tool.ts";
import { validateItemPreview } from "./art-item-preview.ts";
import { decodePng } from "./art-png.ts";
import {
  createPaletteSwatch,
  prepareStaticReference,
  measureGrid,
} from "./static-art.ts";
import {
  artOutput,
  findBoundMod,
  getPalette,
  jobPath,
  modFile,
  portablePath,
  readArtReference,
  readPlayerReference,
  readRequired,
  requireArtPrompt,
  type ArtSettingsSource,
  type ArtToolContext,
} from "./art-tool-files.ts";
import {
  failureCode,
  runPaidArtJob,
  type GenerationReceipt,
} from "./paid-art-job.ts";

export function artCanvas(
  width: number,
  height: number,
  override?: unknown,
): [number, number] {
  const scale = Math.ceil(Math.sqrt(921600 / (width * height)));
  const initial =
    width === height && width <= 1024
      ? [1024, 1024]
      : [width * scale, height * scale];
  const [w, h] = initial;
  const suggested = [
    Math.max(w, Math.ceil(h / 3)),
    Math.max(h, Math.ceil(w / 3)),
  ];
  const canvas = override === undefined ? suggested : override;
  if (
    !Array.isArray(canvas) ||
    canvas.length !== 2 ||
    !canvas.every((n) => Number.isSafeInteger(n) && n > 0 && n <= 4096) ||
    canvas[0] < width ||
    canvas[1] < height ||
    canvas[0] * canvas[1] < 921600 ||
    canvas[0] * canvas[1] > 4194304 ||
    Math.max(...canvas) > 3 * Math.min(...canvas)
  )
    throw Error("INVALID_CANVAS");
  return [canvas[0], canvas[1]];
}

export const generationFields = {
  pose: Type.Optional(Type.Boolean()),
  canvas: Type.Optional(
    Type.Array(Type.Integer(), {
      minItems: 2,
      maxItems: 2,
      description:
        "Use canvas with action=refs without a sheet or with action=generate for a static image. Specify [width,height] in pixels. Omit canvas to fit the reference automatically.",
    }),
  ),
  video: Type.Optional(
    Type.Union([
      Type.Literal("submit"),
      Type.Literal("resume"),
      Type.Literal("process"),
    ]),
  ),
  frames: Type.Optional(
    Type.Array(Type.Integer({ minimum: 0 }), { minItems: 1, maxItems: 32 }),
  ),
  lastFrame: Type.Optional(Type.String()),
};

export async function runArtGeneration(
  params: ArtParams,
  ctx: ArtToolContext,
  settings: ArtSettingsSource,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  try {
    const workspace = realpathSync.native(ctx.cwd);
    const mod = findBoundMod(ctx, workspace, params);
    const out = artOutput(workspace, mod, params);
    signal?.throwIfAborted();
    if (params.video) {
      validateItemPreview(params, 0, 0);
      if (params.video === "submit" && params.action !== "generate")
        throw Error("INVALID_ACTION");
      if (params.video === "submit") {
        const target = measureGrid(
          readArtReference(workspace, mod, params.reference),
          params.block,
        );
        if (!target.visible) throw Error("EMPTY_REFERENCE");
        if (target.uncertain) throw Error("VERIFY_GRID");
      }
      const { runBattleVideoTool } = await import("./battle-video-tool.ts");
      return await runBattleVideoTool(
        workspace,
        mod,
        params,
        ctx,
        settings,
        signal,
      );
    }
    if (params.action !== "generate") throw new Error("INVALID_ACTION");
    const name =
      params.name ?? (out && createHash("sha256").update(out).digest("hex"));
    const job = jobPath(workspace, mod, "art-", name);

    const source = readArtReference(workspace, mod, params.reference);
    const grid = measureGrid(source, params.block);
    validateItemPreview(params, grid.width, grid.height);
    if (!grid.visible) throw Error("EMPTY_REFERENCE");
    if (grid.uncertain) throw Error("VERIFY_GRID");
    const canvas = artCanvas(grid.width, grid.height, params.canvas);
    const { png, geometry } = prepareStaticReference(source, canvas);
    const palette = getPalette(workspace, mod, params.palette);
    if (!palette || palette.length > 256) throw new Error("PALETTE_REQUIRED");
    const references = [{ name: "style.png", bytes: png }];
    const identity = readPlayerReference(workspace, mod, params.playerRef);
    if (params.pose && identity) references.push(identity);
    references.push({
      name: "palette.png",
      bytes: createPaletteSwatch(palette),
    });
    const [x, y, w, h] = geometry.crop;
    const margins = {
      left: x,
      top: y,
      right: canvas[0] - x - w,
      bottom: canvas[1] - y - h,
    };
    let prompt =
      requireArtPrompt(params.prompt) +
      " Match the framing, pixel scale and shading of image 1. Use the palette in image " +
      references.length +
      ".";
    prompt +=
      " Native grid " +
      grid.block +
      "x" +
      grid.block +
      " pixels. Draw each block " +
      geometry.scale * grid.block +
      " pixels wide. Preserve transparent margins (left, top, right, bottom): " +
      Object.values(margins).join(", ") +
      ".";
    if (params.pose)
      prompt +=
        " Side view. Keep the baseline and frame spacing." +
        (identity ? " Preserve the approved design in image 2." : "");
    let mask: Buffer | undefined;
    if (params.mask) {
      mask = readRequired(
        workspace,
        modFile(workspace, mod, params.mask, ".png"),
      );
      const { width, height } = decodePng(mask);
      if (width !== geometry.size[0] || height !== geometry.size[1])
        throw new Error("MASK_SIZE_MISMATCH");
      const selection = measureGrid(mask, grid.block);
      if (
        !selection.visible ||
        selection.origin.some((v, i) => v !== grid.origin[i])
      )
        throw Error("MASK_SIZE_MISMATCH");
      references.push({
        name: "mask.png",
        bytes: prepareStaticReference(mask, canvas).png,
      });
      prompt += " Image " + references.length + " is the edit mask.";
    }
    if (!params.pose && identity) {
      references.push(identity);
      prompt +=
        " Preserve the character design in image " + references.length + ".";
    }
    const metadata = {
      geometry,
      grid,
      margins,
      reference: portablePath(workspace, join(job, "original.png")),
      request: portablePath(workspace, join(job, "request.json")),
    };
    const { finishStaticArt } = await import("./static-art-tool.ts");
    return await runPaidArtJob<GenerationReceipt, Record<string, unknown>>({
      pi: settings,
      ctx,
      workspace,
      job,
      out,
      signal,
      dialog: {
        title: "Generate Terraria art",
        message:
          "Send the prompt and reference images to Ark for one paid image?",
      },
      prepare: async () => ({
        canvas,
        references,
        localFiles: [
          { name: "original.png", bytes: source },
          ...(mask ? [{ name: "native-mask.png", bytes: mask }] : []),
        ],
        receipt: (region) => ({
          version: 1,
          region,
          prompt,
          aspectRatio: canvas.join(":"),
          background: "transparent",
          geometry,
          masked: !!mask,
          palette,
          grid,
          margins,
        }),
      }),
      finish: async (_recipe, bytes, raw) => ({
        ...metadata,
        raw,
        ...(await finishStaticArt(
          workspace,
          mod,
          {
            modDir: params.modDir,
            type: params.type,
            reference: params.reference,
            name: params.name,
            action: "process",
            itemPreview: params.itemPreview,
            source: raw,
            geometry,
            block: grid.block,
          },
          source,
          bytes,
          palette,
          mask,
          signal,
          job,
          out,
        )),
      }),
      failed: (error) => ({
        ok: false,
        ...error,
        ...(error.raw && error.code !== "OUTPUT_EXISTS" ? metadata : {}),
      }),
    });
  } catch (error) {
    toolFailure(error);
    return { ok: false, code: failureCode(error, "INVALID_ART_INPUT", signal) };
  }
}
