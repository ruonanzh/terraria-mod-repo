import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { join } from "node:path";
import { runArtGeneration } from "../lib/art-generation.ts";
import {
  hasRecolorInput,
  runStaticArtTool,
  type ArtParams,
} from "../lib/static-art-tool.ts";
import { readRequired } from "../lib/art-tool-files.ts";
import { previewMarkdown } from "../lib/asset-worker.ts";
import { truncate } from "../lib/tool-output.ts";
import { toolFailure } from "../lib/mod-artifacts.ts";
import {
  registerIconChatDelivery,
  markdownPath,
} from "../lib/icon-chat-delivery.ts";

import { normalizeItemParams } from "../lib/art-item-preview.ts";
import { runArtSheet } from "../lib/art-sheet.ts";
import { generateArtwork, artReply } from "../lib/art-commands.ts";

export default function register(pi: ExtensionAPI) {
  const deliver = registerIconChatDelivery(pi);
  pi.registerTool({
    name: "generate_2d_asset",
    label: "Generate Terraria artwork",
    description:
      "Generate an image or video with Ark after paid confirmation. Finish a saved job offline or resume a submitted video. Returns output paths and task information.",
    promptSnippet:
      "Generate Terraria images and videos or finish saved artwork.",
    promptGuidelines: [
      "Use generate_2d_asset for requested new artwork. Confirm each paid request separately.",
      "Use generate_2d_asset resume for a pending video and finish for offline processing. Never resubmit an uncertain job.",
    ],
    parameters: Type.Object({
      action: Type.Union([
        Type.Literal("generate"),
        Type.Literal("finish"),
        Type.Literal("resume"),
      ]),
      type: Type.Union([Type.Literal("image"), Type.Literal("video")]),
      prompt: Type.Optional(
        Type.String({
          description:
            "Describe the requested artwork or motion for generation.",
        }),
      ),
      reference: Type.Optional(
        Type.String({
          description:
            "Style PNG for an image or approved first frame for a video. Use a project path or an extracted PNG.",
        }),
      ),
      playerRef: Type.Optional(
        Type.String({
          description: "Optional player reference image for image generation.",
        }),
      ),
      out: Type.Optional(
        Type.String({
          description:
            "Workspace-relative PNG or MP4 in the bound project. Use the returned path.",
        }),
      ),
      source: Type.Optional(
        Type.String({ description: "Saved raw PNG for offline finishing." }),
      ),
      size: Type.Optional(
        Type.Array(Type.Integer({ minimum: 1 }), {
          minItems: 2,
          maxItems: 2,
          description:
            "Target image width and height in pixels. Defaults to the reference size.",
        }),
      ),
      block: Type.Optional(
        Type.Integer({
          minimum: 1,
          description: "Pixel block size. Omit for automatic detection.",
        }),
      ),
      palette: Type.Optional(
        Type.Union(
          [Type.String(), Type.Array(Type.String(), { maxItems: 256 })],
          { description: "Optional color list or project palette file." },
        ),
      ),
      chromaKey: Type.Optional(
        Type.String({
          description: "Background color to remove when finishing an image.",
        }),
      ),
      taskId: Type.Optional(
        Type.String({
          description: "Saved video task ID for resume or finish.",
        }),
      ),
      frames: Type.Optional(
        Type.Array(Type.Integer({ minimum: 0 }), {
          minItems: 1,
          maxItems: 32,
          description:
            "Up to 32 increasing zero-based frame indices for offline video extraction.",
        }),
      ),
    }),
    async execute(_id, params, signal, _update, ctx) {
      if (params.type === "image" || params.type === "video") {
        return artReply(ctx, params.out, () =>
          generateArtwork(params, ctx, pi, signal),
        );
      }
      // Older callers can still use their original job names and receipts.
      let p = params as unknown as ArtParams;
      let details: Record<string, unknown>;
      try {
        p = normalizeItemParams(p);
        if (hasRecolorInput(p))
          details = await runStaticArtTool(p, ctx, signal);
        else
          details =
            p.action === "generate" || p.video
              ? await runArtGeneration(p, ctx, pi, signal)
              : p.action === "animate" ||
                  p.action === "assemble" ||
                  (p.type === "item_sheet" && p.action === "check") ||
                  (p.sheet && p.action !== "process")
                ? await runArtSheet(p, ctx, signal)
                : await runStaticArtTool(p, ctx, signal);
      } catch (error) {
        toolFailure(error);
        if (error instanceof Error && /^INVALID_\w+: /.test(error.message))
          throw error;
        const code =
          error instanceof Error ? error.message : "INVALID_ART_INPUT";
        if (
          !/^(NO_BOUND_MOD|HELPER_READ_ONLY|OUTPUT_CONFLICT|INPUT_NOT_FOUND|CANCELLED)$/.test(
            code,
          )
        )
          throw Error(
            code +
              ": Check the reference, selected project, crop and pixel block.",
            { cause: error },
          );
        details = { ok: false, code };
      }
      const code = String(details.code ?? "");
      const cachedStatic = details.raw && p.action === "generate" && !p.video;
      if (
        !details.ok &&
        !cachedStatic &&
        /^(INVALID_|WRONG_MOD|PALETTE_REQUIRED|MASK_SIZE|EMPTY_REFERENCE|APPROVED_FRAME_REQUIRED)/.test(
          code,
        )
      )
        throw Error(
          code +
            ": Correct the input before continuing. Do not resubmit a paid job.",
        );
      const status = details.ok
        ? details.warning || details.review
          ? "WARN"
          : "PASS"
        : details.raw || code === "VIDEO_TASK_PENDING"
          ? "PARTIAL"
          : "FAIL";
      let body = status + " " + truncate(JSON.stringify(details), 120, 32000);
      const output = details.output ?? details.path;
      if (
        details.ok &&
        p.out &&
        typeof output === "string" &&
        output !== p.out.replaceAll("\\", "/")
      )
        body += "\nNOTE: OUTPUT_CONFLICT. Renamed to " + output + ".";
      if (status !== "PASS") {
        const next =
          details.next ??
          (details.animation
            ? details.ok
              ? "Review the animation preview and reported frame issues before using the sheet."
              : "Clear visible pixels from the two gap rows after each frame and run check again."
            : undefined) ??
          (cachedStatic
            ? code === "OUTPUT_EXISTS"
              ? "This raw PNG belongs to a previous job. Do not regenerate it. 1. Check that job's original.png. 2. Use action=process with original.png as reference and the raw PNG path as source. 3. Omit name or specify a new name."
              : status === "WARN"
                ? "Review the preview and check results. For offline changes use process with the raw path as source and the matching reference. Do not regenerate."
                : "Use process offline with the raw path as source and the matching reference to reuse saved settings. Omit name or choose a fresh name. Verify crop if the canvas differs. Do not regenerate."
            : undefined) ??
          (code === "VERIFY_GRID"
            ? "Check the drawing code for the pixel size. Before generation, set block to the verified integer size."
            : /CANCEL|NOT_CONFIRMED/.test(code)
              ? "Stop. Do not retry without a new player request."
              : code === "VIDEO_SUBMIT_UNCERTAIN"
                ? "Check provider task history. Do not submit again."
                : code === "VIDEO_TASK_PENDING" ||
                    code === "VIDEO_RESUME_REQUIRED"
                  ? "Set video=resume. Keep the same job name. Do not submit the job again."
                  : details.raw
                    ? "Use process with the saved raw PNG after checking the actual crop. Do not regenerate."
                    : code === "NO_BOUND_MOD" || code === "HELPER_READ_ONLY"
                      ? "Open a session bound to the intended project."
                      : code === "OUTPUT_CONFLICT"
                        ? "Keep the previous result. Choose a fresh name for this offline operation."
                        : code === "INPUT_NOT_FOUND"
                          ? "Extract the original again or check the project-relative file."
                          : p.action === "generate" || p.video
                            ? "Check provider setup and the saved request or task status. Do not resubmit."
                            : "Review the indicated dimensions and grid samples before using this texture.");
        body += "\nNEXT: " + next;
      }
      if (typeof details.motionReport === "string")
        body +=
          "\n[Frame motion and edge review](" +
          markdownPath(details.motionReport) +
          ")";
      if (typeof details.card === "string") {
        if (
          details.ok &&
          details.animation &&
          typeof details.output === "string"
        ) {
          const { ticksPerFrame, frames, world } = details.animation as {
            ticksPerFrame: number;
            frames: number;
            world: boolean;
          };
          body +=
            "\nFor a new tModLoader item, register Main.RegisterItemAnimation(Type, new DrawAnimationVertical(" +
            ticksPerFrame +
            ", " +
            frames +
            ")).";
          if (world)
            body +=
              " Set ItemID.Sets.AnimatesAsSoul[Type] = true for world drops.";
          else body += " The world drop stays static.";
          body +=
            "\nSend the animation preview, Art Card and [finished PNG](" +
            markdownPath(details.output) +
            ") to the player.";
        } else if (
          !details.animation &&
          (p.type === "item_sheet" || p.itemPreview !== undefined)
        )
          body +=
            "\nSend the item card link and preview below to the player in your next reply.";
        body += "\n[Review and annotate](" + markdownPath(details.card) + ")";
      }
      if (typeof details.wear === "string")
        body += "\n[Try-on overlay](" + markdownPath(details.wear) + ")";
      if (typeof details.firstCheck === "string")
        body +=
          "\n[First frame check](" + markdownPath(details.firstCheck) + ")";
      if (typeof details.tailCheck === "string")
        body += "\n[Tail frame check](" + markdownPath(details.tailCheck) + ")";
      const preview = details.preview;
      if (typeof preview === "string" && /\.png$/i.test(preview))
        body += "\n" + previewMarkdown(preview);
      if (Array.isArray(details.states))
        for (const [index, state] of details.states.entries()) {
          if (typeof state.strip === "string")
            body +=
              "\n[State " +
              (index + 1) +
              " frames](" +
              markdownPath(state.strip) +
              ")";
          if (typeof state.animated === "string")
            body +=
              "\n[State " +
              (index + 1) +
              " animation](" +
              markdownPath(state.animated) +
              ")";
        }
      body = truncate(body, 198, 47900);
      if (typeof preview === "string" && /\.png$/i.test(preview)) {
        const bytes = readRequired(ctx.cwd, join(ctx.cwd, preview));

        deliver(ctx, preview, p, details);
        return {
          content: [
            { type: "text" as const, text: body },
            {
              type: "image" as const,
              mimeType: "image/png",
              data: bytes.toString("base64"),
            },
          ],
          details,
        };
      }
      return { content: [{ type: "text" as const, text: body }], details };
    },
  });
}
