import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { artReply, previewArtwork } from "../lib/art-commands.ts";

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "preview_2d_asset",
    label: "Preview Terraria artwork",
    description:
      "Preview Terraria artwork offline. Use image to inspect a PNG, compare textures or view one frame with an optional pixel grid. Long sheets with known layouts can wrap into rows. Use on_ground to check ground alignment. Without a bound project, return inline previews only. In a bound project, types other than image and on_ground create an Art Card. With wearable and frame, return only the two inline images. The animation and animated_item types also save an APNG for the first action with multiple frames. Wearable previews show the equipment layer and the character wearing it. Use frame to inspect a specific player pose. Wearable also saves an APNG of the available actions. Wearable, mount, furniture, block, grass and wall save a Preview PNG. Preview timing does not change playback in Terraria.",
    promptSnippet:
      "Inspect PNGs, compare replacements on characters and in sample scenes, and create Art Cards offline.",
    promptGuidelines: [
      "Use preview_2d_asset with image to inspect a PNG or sprite sheet. Use image with out to save a player attachment in the bound project. Use the matching art type for a scene preview.",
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
          Type.Literal("wearable"),
          Type.Literal("mount"),
          Type.Literal("furniture"),
          Type.Literal("block"),
          Type.Literal("grass"),
          Type.Literal("wall"),
        ],
        {
          description:
            "Use item for a static inventory icon, animated_item for an animated item sheet, food for the three food states and animation for other animated sprites. Use wearable for equipment, hair or player parts. Use mount for riding. Use furniture for furniture after placement, block for terrain blocks, grass for grass surfaces and wall for background walls.",
        },
      ),
      itemId: Type.Optional(
        Type.Integer({
          description:
            "Optional. For furniture only. Use the vanilla item ID to select one style. The tool can also find the tile texture key from this ID.",
        }),
      ),
      compareKey: Type.Optional(
        Type.String({
          description:
            "Optional. For image only. Use this texture for comparison, frame layout and pixel scale. Takes priority over key. If neither key is supplied, use the Resource Pack source path. With grid=true, show only the input.",
        }),
      ),
      key: Type.Optional(
        Type.String({
          description:
            "Optional. Vanilla resource key for the original texture and layout. Defaults to the key in the Resource Pack source path. For image, supply key alone to use the layout without comparison. Scene previews need a key. Furniture can also use itemId.",
        }),
      ),
      frames: Type.Optional(
        Type.Integer({
          minimum: 1,
          description:
            "Optional. Frame count for a vertical sprite sheet. The original layout takes priority. For image, use with frame. For on_ground, defaults to 1. Required for animation and animated_item without a known layout.",
        }),
      ),
      frame: Type.Optional(
        Type.Integer({
          minimum: 0,
          description:
            "Optional. Zero-based frame index for image, on_ground and wearable. With image, the default is the complete PNG. With on_ground, the default is frame 0. For wearable, use the player pose number. The default is the first pose that shows the change.",
        }),
      ),
      grid: Type.Optional(
        Type.Boolean({
          description:
            "Optional. For image only. Show the input with zero-based logical pixel coordinates. Use the reference grid when available. Defaults to false.",
        }),
      ),
      duration: Type.Optional(
        Type.Number({
          exclusiveMinimum: 0,
          description:
            "Optional. For animation and animated_item only. Seconds per preview loop. Original timing takes priority when available. Otherwise, defaults to 10 FPS.",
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
              "Optional. For animation and animated_item only. Replace the original action sequences and timing. Use zero-based frame numbers in playback order.",
          },
        ),
      ),
      source: Type.String({
        description:
          "A project PNG or an extracted game PNG. For image and on_ground, you can also supply an absolute path to a local PNG or chat attachment. For wearable and mount, the preview uses matching layers from the same pack and fills missing layers with vanilla textures.",
      }),
      out: Type.Optional(
        Type.String({
          description:
            "Optional. For image only. Save an exact copy of the complete input PNG, including when the preview shows one frame or a grid. Use the returned path.",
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
