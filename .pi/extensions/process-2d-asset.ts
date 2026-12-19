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
      'Recolor a PNG or animate a single item icon offline. Returns the finished PNG path. Animation also returns frame timing. Use preview with `preview="item"` to create an HTML Art Card from an existing project PNG.',
    promptSnippet: "Recolor PNGs or create item animations offline.",
    promptGuidelines: [
      "Use process_2d_asset for local recoloring and item animation. Reuse the returned PNG for packaging.",
    ],
    parameters: Type.Object({
      action: Type.Union([
        Type.Literal("recolor"),
        Type.Literal("animate"),
        Type.Literal("preview"),
      ]),
      preview: Type.Optional(
        Type.Literal("item", {
          description:
            "Set item to generate an HTML Art Card for an inventory icon.",
        }),
      ),
      source: Type.String({
        description:
          "Project PNG or the extracted PNG returned by find_game_asset.",
      }),
      out: Type.Optional(
        Type.String({
          description:
            "Workspace-relative PNG in the bound project. If the file exists, the tool appends a UUID. Use the returned path.",
        }),
      ),
      crop: Type.Optional(
        Type.Array(Type.Integer({ minimum: 0 }), {
          minItems: 4,
          maxItems: 4,
          description: "Source rectangle [x,y,width,height] in PNG pixels.",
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
          description: "Number of frames from 2 to 64.",
        }),
      ),
      duration: Type.Optional(
        Type.Number({ exclusiveMinimum: 0, description: "Seconds per loop." }),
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
