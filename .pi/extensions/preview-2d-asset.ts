import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { artReply, previewArtwork } from "../lib/art-commands.ts";

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "preview_2d_asset",
    label: "Preview Terraria artwork",
    description:
      "Preview Terraria artwork offline. Use image to inspect a PNG or a complete sprite sheet. Use compareKey to display another texture alongside the input PNG at the same scale. The images can have different dimensions. Use out to save an exact copy of the input PNG. Use on_ground to compare a sprite with the Guide NPC and check its bottom transparent margin. Create an Art Card for a static item icon, an animated item icon, a food sheet or a character animation. For an Art Card, use key to identify the original texture and its frame layout. A Resource Pack path provides the vanilla resource key automatically. Use the original frame layout when available. Preview timing does not change playback in Terraria. Inline previews target a short side of 256 pixels. The longest side is at most 1600 pixels. The grid check uses the original PNG.",
    promptSnippet:
      "Inspect PNGs, compare vanilla and replacement textures, preview animations and create Art Cards offline.",
    promptGuidelines: [
      "Use preview_2d_asset with image to inspect a PNG or sprite sheet. Use out to keep a copy of a player attachment. Use the matching art type to create an Art Card.",
    ],
    parameters: Type.Object({
      type: Type.Union(
        [
          Type.Literal("image"),
          Type.Literal("on_ground"),
          Type.Literal("item"),
          Type.Literal("animated_item"),
          Type.Literal("food"),
          Type.Literal("animation"),
        ],
        {
          description:
            "Use item for a static inventory icon, animated_item for an animated item sheet, food for the three food states and animation for other sprite sheets.",
        },
      ),
      compareKey: Type.Optional(
        Type.String({
          description:
            "Optional. For image only. Resource key of the texture to compare with the input PNG. Defaults to the key in a Resource Pack source path.",
        }),
      ),
      key: Type.Optional(
        Type.String({
          description:
            "Optional. For Art Cards and on_ground. Vanilla resource key for the original texture and frame layout. Defaults to the key in a Resource Pack source path.",
        }),
      ),
      frames: Type.Optional(
        Type.Integer({
          minimum: 1,
          description:
            "Optional. Frame count for a vertical sprite sheet when the original layout is unavailable.",
        }),
      ),
      frame: Type.Optional(
        Type.Integer({
          minimum: 0,
          description:
            "Optional. Zero-based frame index for on_ground. Defaults to 0.",
        }),
      ),
      duration: Type.Optional(
        Type.Number({
          exclusiveMinimum: 0,
          description:
            "Optional. Seconds per preview loop. Use the original timing when available.",
        }),
      ),
      actions: Type.Optional(
        Type.Object(
          {},
          {
            additionalProperties: Type.Array(Type.Integer({ minimum: 0 }), {
              minItems: 1,
            }),
            description:
              "Optional. Named animation sequences in display order. Use zero-based frame numbers.",
          },
        ),
      ),
      source: Type.String({
        description:
          "A project PNG or an extracted game PNG. For image and on_ground, you can also supply an absolute path to a local PNG or chat attachment.",
      }),
      out: Type.Optional(
        Type.String({
          description:
            "Optional. For image only. Save an exact copy of the original PNG in the bound project. Use the returned path.",
        }),
      ),
    }),
    async execute(_id, params, signal, _update, ctx) {
      return artReply(params.out, () =>
        previewArtwork(
          params as Parameters<typeof previewArtwork>[0],
          ctx,
          signal,
        ),
      );
    },
  });
}
