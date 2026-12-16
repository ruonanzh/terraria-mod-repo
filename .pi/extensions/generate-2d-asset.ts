import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { join } from "node:path";
import { runArtGeneration, generationFields } from "../lib/art-generation.ts";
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

import { sheetFields, runArtSheet } from "../lib/art-sheet.ts";
const actions = [
  "refs",
  "generate",
  "process",
  "recolor",
  "check",
  "assemble",
] as const;
const colorPattern = "^#[0-9A-Fa-f]{6}$";
const color = Type.String({ pattern: colorPattern });
const artTypes = [
  "static",
  "item_sheet",
  "npc",
  "town_npc",
  "projectile",
  "equipment",
  "hair",
  "player_skin",
] as const;
const text = Type.Optional(Type.String());
const vector = (n: number) =>
  Type.Array(Type.Integer(), { minItems: n, maxItems: n });
export default function register(pi: ExtensionAPI) {
  const deliver = registerIconChatDelivery(pi);
  pi.registerTool({
    name: "generate_2d_asset",
    label: "Create Terraria art",
    description:
      "Measure an extracted reference PNG, generate paid art with confirmation, process a cached source or check a PNG. Use assemble with a verified sheet layout for frame mapping. Writes new previews under the bound modDir. Use a workspace-relative reference or the original PNG path from find_game_asset. Use crop [x,y,width,height] or the returned geometry for padded art. Use action=recolor to edit the reference offline without a source. Choose one mode and its matching color input.",
    promptSnippet: "Measure, recolor, generate and verify Terraria PNG art.",
    promptGuidelines: [
      "Use generate_2d_asset refs before processing. Use generate_2d_asset generate only for requested new art. Reuse the raw source for offline changes.",
    ],
    parameters: Type.Object({
      action: Type.Union(actions.map((v) => Type.Literal(v))),
      type: Type.Union(artTypes.map((v) => Type.Literal(v))),
      modDir: Type.String(),
      reference: Type.String(),
      source: text,
      name: text,
      prompt: text,
      playerRef: text,
      mask: Type.Optional(
        Type.String({
          description:
            "For process, a nontransparent mask selects cells. For recolor, use a project PNG the same size as the reference. Nonzero alpha selects pixels.",
        }),
      ),
      mode: Type.Optional(
        Type.Union(
          [Type.Literal("map"), Type.Literal("hue"), Type.Literal("gradient")],
          {
            description:
              "Required for action=recolor. Choose map, hue or gradient.",
          },
        ),
      ),
      map: Type.Optional(
        Type.Object(
          {},
          {
            additionalProperties: color,
            description:
              "Required for mode=map. Map exact #RRGGBB keys to #RRGGBB values. Unlisted colors stay unchanged.",
          },
        ),
      ),
      targetColor: Type.Optional(
        Type.String({
          pattern: colorPattern,
          description:
            "Required for mode=hue. Set chromatic pixels to the hue of this non-gray #RRGGBB color. Preserve HSL saturation and lightness.",
        }),
      ),
      gradient: Type.Optional(
        Type.Array(color, {
          minItems: 2,
          description:
            "Required for mode=gradient. Supply at least two #RRGGBB colors from dark to light.",
        }),
      ),
      chromaKey: text,
      palette: Type.Optional(
        Type.Union([
          Type.String(),
          Type.Array(Type.String(), { maxItems: 256 }),
        ]),
      ),
      block: Type.Optional(Type.Integer({ minimum: 1 })),
      crop: Type.Optional(vector(4)),
      geometry: Type.Optional(
        Type.Object({
          size: vector(2),
          canvas: vector(2),
          crop: vector(4),
          scale: Type.Integer({ minimum: 1 }),
        }),
      ),
      recolor: Type.Optional(
        Type.Object(
          {},
          {
            additionalProperties: Type.String(),
            description:
              "Legacy #RRGGBB mapping for action=process only. Use map for action=recolor with mode=map.",
          },
        ),
      ),
      ...generationFields,
      ...sheetFields,
    }),
    async execute(_id, params, signal, _update, ctx) {
      const p = params as unknown as ArtParams;
      let details: Record<string, unknown>;
      try {
        if (hasRecolorInput(p))
          details = await runStaticArtTool(p, ctx, signal);
        else
          details =
            p.action === "generate" || p.video
              ? await runArtGeneration(p, ctx, pi, signal)
              : p.action === "assemble" || (p.sheet && p.action !== "process")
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
      if (
        !details.ok &&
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
      if (status !== "PASS") {
        const next =
          details.next ??
          (code === "VERIFY_GRID"
            ? "Check the drawing code and set block to the verified integer size before generation."
            : /CANCEL|NOT_CONFIRMED/.test(code)
              ? "Stop. Do not retry without a new player request."
              : code === "VIDEO_SUBMIT_UNCERTAIN"
                ? "Check provider task history. Do not submit again."
                : code === "VIDEO_TASK_PENDING" ||
                    code === "VIDEO_RESUME_REQUIRED"
                  ? "Resume video with the same name. Do not submit again."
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
      if (typeof details.card === "string")
        body += "\n[Review and annotate](" + markdownPath(details.card) + ")";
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

        deliver(ctx, preview);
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
