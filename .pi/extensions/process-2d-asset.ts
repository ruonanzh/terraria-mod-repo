import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { artReply, processArtwork } from "../lib/art-commands.ts";

const colorPattern = "^#[0-9A-Fa-f]{6}$";
const color = Type.String({ pattern: colorPattern });

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "process_2d_asset",
    label: "Process Terraria artwork",
    description:
      "Process PNGs and sprite sheets offline. Recolor artwork, restore a consistent 2 × 2 pixel grid with pixelate, or add a colored inner outline. Animate a static item icon. Recolor, pixelate and outline keep the original canvas dimensions when processing a complete PNG. For an item replacement, use the vanilla resource key to preserve the original animation layout. Use preview_2d_asset to inspect the result or create an Art Card.",
    promptSnippet:
      "Recolor, pixelate or outline PNGs and animate item icons offline.",
    promptGuidelines: [
      "Use process_2d_asset for offline recoloring, pixel grid repair, optional outlines and item animation. Use the selected PNG for packaging.",
    ],
    parameters: Type.Object({
      action: Type.Union([
        Type.Literal("recolor"),
        Type.Literal("pixelate"),
        Type.Literal("outline"),
        Type.Literal("animate"),
      ]),
      key: Type.Optional(
        Type.String({
          description:
            "Optional. Vanilla resource key without the file extension. Defaults to the key in a Resource Pack output path. Use the original frame layout when available.",
        }),
      ),
      outline: Type.Optional(
        Type.Union([Type.Literal("adaptive"), Type.Literal("uniform")], {
          description:
            "Optional. Defaults to adaptive. Adaptive darkens thick edges more than thin details. Uniform applies the same shading to all edges.",
        }),
      ),
      source: Type.String({
        description:
          "Project PNG or the extracted PNG returned by find_game_asset.",
      }),
      out: Type.String({
        description:
          "Workspace-relative PNG in the bound project. If the file exists, the tool appends a UUID. Use the returned path.",
      }),
      crop: Type.Optional(
        Type.Array(Type.Integer({ minimum: 0 }), {
          minItems: 4,
          maxItems: 4,
          description:
            "Optional. Source rectangle [x,y,width,height] in PNG pixels. The output contains only this rectangle.",
        }),
      ),
      mask: Type.Optional(
        Type.String({
          description:
            "Same-size PNG. Nonzero alpha selects pixels for recoloring.",
        }),
      ),
      mode: Type.Optional(
        Type.Union(
          [Type.Literal("map"), Type.Literal("hue"), Type.Literal("gradient")],
          {
            description:
              "Use map for exact replacements, hue for a hue shift or gradient for shading.",
          },
        ),
      ),
      map: Type.Optional(
        Type.Object(
          {},
          {
            additionalProperties: color,
            description:
              "Exact #RRGGBB replacements. Other colors stay unchanged.",
          },
        ),
      ),
      targetColor: Type.Optional(
        Type.String({
          pattern: colorPattern,
          description: "Non-gray #RRGGBB hue target.",
        }),
      ),
      gradient: Type.Optional(
        Type.Array(color, {
          minItems: 2,
          description: "Two or more #RRGGBB colors from dark to light.",
        }),
      ),
      animation: Type.Optional(
        Type.Union([
          Type.Literal("glow"),
          Type.Literal("twinkle"),
          Type.Literal("pulse"),
          Type.Literal("shine"),
        ]),
      ),
      frames: Type.Optional(
        Type.Integer({
          minimum: 2,
          maximum: 64,
          description:
            "Optional. Number of frames for a new item animation, from 2 to 64. A known vanilla animation uses its original frame count.",
        }),
      ),
      duration: Type.Optional(
        Type.Number({
          exclusiveMinimum: 0,
          description:
            "Optional. Seconds per loop for a new item animation. A Resource Pack cannot change the game's playback speed.",
        }),
      ),
      strength: Type.Optional(
        Type.Number({
          exclusiveMinimum: 0,
          maximum: 1,
          description: "Effect strength above zero and up to one.",
        }),
      ),
    }),
    async execute(_id, params, signal, _update, ctx) {
      return artReply(params.out, () => processArtwork(params, ctx, signal));
    },
  });
}
