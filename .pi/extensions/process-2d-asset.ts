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
            "Optional. For pixelate, outline and animate only. Vanilla resource key without the file extension. Defaults to the key in the Resource Pack output path. Use the original frame layout when available.",
        }),
      ),
      outline: Type.Optional(
        Type.Union([Type.Literal("adaptive"), Type.Literal("uniform")], {
          description:
            "Optional. For outline only. Defaults to adaptive. Adaptive darkens thick edges more than thin details. Uniform applies the same shading to all edges.",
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
            "Optional. Rectangle [x, y, width, height] in PNG pixels. For animate, crop the source before animation. For other actions, return only the selected region.",
        }),
      ),
      mask: Type.Optional(
        Type.String({
          description:
            "Optional. For recolor only. PNG with the same dimensions as the source. Nonzero alpha selects pixels.",
        }),
      ),
      mode: Type.Optional(
        Type.Union(
          [Type.Literal("map"), Type.Literal("hue"), Type.Literal("gradient")],
          {
            description:
              "Optional. Required for recolor. Use map for exact replacements, hue to change existing hues or gradient to map brightness to colors.",
          },
        ),
      ),
      map: Type.Optional(
        Type.Object(
          {},
          {
            additionalProperties: color,
            description:
              "Optional. Required for recolor with mode=map. Exact #RRGGBB replacements. Other colors stay unchanged.",
          },
        ),
      ),
      targetColor: Type.Optional(
        Type.String({
          pattern: colorPattern,
          description:
            "Optional. Required for recolor with mode=hue. Non-gray #RRGGBB target color.",
        }),
      ),
      gradient: Type.Optional(
        Type.Array(color, {
          minItems: 2,
          description:
            "Optional. Required for recolor with mode=gradient. Two or more #RRGGBB colors from dark to light.",
        }),
      ),
      animation: Type.Optional(
        Type.Union(
          [
            Type.Literal("glow"),
            Type.Literal("twinkle"),
            Type.Literal("pulse"),
            Type.Literal("shine"),
          ],
          {
            description:
              "Optional. Required for animate. Choose glow, twinkle, pulse or shine.",
          },
        ),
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
          description:
            "Optional. For animate only. Item animation strength (pulse, glow, shine or twinkle). Range: (0, 1]. Defaults to 0.65.",
        }),
      ),
    }),
    async execute(_id, params, signal, _update, ctx) {
      return artReply(params.out, () => processArtwork(params, ctx, signal));
    },
  });
}
