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

import { normalizeItemParams } from "../lib/art-item-preview.ts";
import { sheetFields, runArtSheet } from "../lib/art-sheet.ts";
const actions = [
  "refs",
  "generate",
  "process",
  "recolor",
  "check",
  "assemble",
  "animate",
] as const;
const colorPattern = "^#[0-9A-Fa-f]{6}$";
const color = Type.String({ pattern: colorPattern });
const artTypes = [
  "static",
  "item",
  "item_sheet",
  "food",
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
      "Create, edit, inspect and preview Terraria PNG artwork, including UI textures, backgrounds, inventory icons, characters, equipment, tiles and sprite sheets. " +
      "Measure image dimensions, pixel grids and colors. Recolor existing images offline with exact color replacement, hue changes, gradients or masks. " +
      "Check candidate images against their references. Generate new artwork with player approval. Process cached images offline. " +
      "Assemble sprite sheets and create supported animations. " +
      "Image operations can produce finished PNGs and previews under the bound modDir. Paid generation requires separate confirmation.",
    promptSnippet:
      "Create, edit, recolor, inspect and preview Terraria PNG textures and sprite sheets.",
    promptGuidelines: [
      "Use generate_2d_asset for Terraria image analysis, editing, recoloring, generation, processing, checks and previews. This includes existing game textures and UI artwork.",
      "Use generate_2d_asset recolor for color changes to existing PNGs. Use check for finished images, including images created or edited with scripts.",
      "Before using generate_2d_asset, follow 2d-art to select the relevant skill. For item, item_sheet or food, follow 2d-item.",
      "Use generate_2d_asset generate only when the player requests new artwork. Obtain separate confirmation for paid generation.",
    ],
    parameters: Type.Object({
      action: Type.Union(
        actions.map((v) => Type.Literal(v)),
        {
          description:
            "Use refs to inspect dimensions, pixel grids, colors or frame layouts. " +
            "Use recolor to change existing colors offline. " +
            "Use check to compare a candidate PNG with its reference. " +
            "Use generate for new artwork. " +
            "Use process to process a raw or cached PNG offline. " +
            "Use assemble to combine or map frames. " +
            "Use animate to create an item animation from one approved image.",
        },
      ),
      type: Type.Union(
        artTypes.map((v) => Type.Literal(v)),
        {
          description:
            "Choose the type by how Terraria uses the texture. " +
            "Use static for general PNG artwork, including UI textures, backgrounds and other images without a dedicated type. " +
            "Use item for a static inventory icon, item_sheet for animated items and food for one PNG with inventory, held and plated food sprites. " +
            "Use npc for enemies and critters. Use town_npc for town residents. Use projectile for projectiles and projectile-based pets. " +
            "Use equipment for sprites displayed on the player when equipped. Use hair for hairstyles and player_skin for player body parts. " +
            "Supply the sheet parameter when the relevant skill requires a frame layout or mapping.",
        },
      ),
      itemPreview: Type.Optional(
        Type.Object(
          {
            held: Type.Optional(Type.Boolean()),
            grip: Type.Optional(
              Type.Array(Type.Integer({ minimum: 0 }), {
                minItems: 2,
                maxItems: 2,
              }),
            ),
          },
          {
            additionalProperties: false,
            description:
              "Item views are automatic. Set held to true or false when known. Use grip for the hand position [x,y] in frame pixels.",
          },
        ),
      ),
      modDir: Type.String(),
      out: Type.Optional(
        Type.String({
          description:
            "Workspace-relative output PNG path under the bound mod directory. If the file exists, the tool appends a UUID to the filename. Use the returned path.",
        }),
      ),
      reference: Type.String({
        description:
          "Workspace-relative original PNG or the PNG path from find_game_asset. Reuse the saved original or an identical reference for offline processing.",
      }),
      source: Type.Optional(
        Type.String({
          description:
            "For process, use the saved raw PNG path to reuse the matching job settings offline. Explicit settings override saved values. For check, supply the candidate PNG.",
        }),
      ),
      name: Type.Optional(
        Type.String({
          description:
            "Required for generate. Use a fresh job name of 1 to 100 ASCII letters, digits, underscores or hyphens. Omit for automatic naming with action=process for static images.",
        }),
      ),
      prompt: Type.Optional(
        Type.String({
          description: "Describe the requested change for paid generation.",
        }),
      ),
      playerRef: text,
      mask: Type.Optional(
        Type.String({
          description:
            "Use a project PNG the same size as the reference. For static images, nonzero mask alpha selects cells with either action=generate or action=process. For recolor, nonzero alpha selects pixels.",
        }),
      ),
      mode: Type.Optional(
        Type.Union(
          [Type.Literal("map"), Type.Literal("hue"), Type.Literal("gradient")],
          {
            description:
              "Required for action=recolor. Use map to replace exact colors and preserve unlisted colors. " +
              "Use hue to change hue while preserving saturation and lightness. Use gradient to remap shading from dark to light. " +
              "Supply a mask to restrict changes to selected pixels.",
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
        Type.Union(
          [Type.String(), Type.Array(Type.String(), { maxItems: 256 })],
          {
            description:
              "Required when using action=generate for static images. Use up to 256 #RRGGBB colors or a project file in GPL or one-color-per-line format.",
          },
        ),
      ),
      block: Type.Optional(
        Type.Integer({
          minimum: 1,
          description:
            "Verified logical pixel size in reference pixels. Omit for grid detection or reuse the saved job value.",
        }),
      ),
      crop: Type.Optional(
        Type.Array(Type.Integer(), {
          minItems: 4,
          maxItems: 4,
          description:
            "Use [x,y,width,height] in PNG pixels. For process without source or for recolor, crop the reference. For process with source, crop the raw PNG.",
        }),
      ),
      geometry: Type.Optional(
        Type.Object(
          {
            size: vector(2),
            canvas: vector(2),
            crop: vector(4),
            scale: Type.Integer({ minimum: 1 }),
          },
          {
            description:
              "For process, use the geometry returned by refs or generate to remove canvas padding. Omit for a matching cached job.",
          },
        ),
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
      frames: Type.Optional(
        Type.Union(
          [Type.Integer({ minimum: 2, maximum: 64 }), generationFields.frames],
          {
            description:
              "For item_sheet, use an integer frame count. For video processing, use an array of source frame indices.",
          },
        ),
      ),
      animation: Type.Optional(
        Type.Union(
          ["glow", "twinkle", "pulse", "shine"].map((v) => Type.Literal(v)),
          {
            description:
              "For animate, choose an offline effect for the approved single PNG in reference.",
          },
        ),
      ),
      sources: Type.Optional(
        Type.Array(Type.String(), {
          minItems: 2,
          maxItems: 64,
          description:
            "For item_sheet assemble, supply equal-size frame PNG paths in playback order.",
        }),
      ),
      duration: Type.Optional(
        Type.Number({
          exclusiveMinimum: 0,
          description:
            "Seconds per item animation loop. For check without saved settings, supply frames and duration.",
        }),
      ),
      strength: Type.Optional(
        Type.Number({
          exclusiveMinimum: 0,
          maximum: 1,
          description: "Effect strength for animate.",
        }),
      ),
      world: Type.Optional(
        Type.Boolean({
          description:
            "Animate the world drop. Defaults to true for new animations.",
        }),
      ),
    }),
    async execute(_id, params, signal, _update, ctx) {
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
