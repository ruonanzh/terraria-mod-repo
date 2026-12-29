import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { artReply, previewArtwork } from "../lib/art-commands.ts";

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "preview_2d_asset",
    label: "Preview Terraria artwork",
    description:
      "Check the pixel grid without changing the source PNG. Use image for a single PNG or a complete sprite sheet. It returns one inline preview with a target short side of 256 pixels. The longest side is at most 1600 pixels. The grid check uses the original PNG. Use out to save an exact copy of the original PNG in the bound project.",
    promptSnippet:
      "Preview PNGs and sprite sheets, check the pixel grid and save original PNGs offline.",
    promptGuidelines: [
      "Use preview_2d_asset with image to inspect a PNG or sprite sheet. Use out to keep a copy of a player attachment.",
    ],
    parameters: Type.Object({
      type: Type.Literal("image"),
      source: Type.String({
        description:
          "A project PNG, an extracted game texture or an absolute path to a local PNG or chat attachment.",
      }),
      out: Type.Optional(
        Type.String({
          description:
            "Optional. Workspace-relative path in the bound project. Save the original PNG without resizing or re-encoding it. Use the returned path.",
        }),
      ),
    }),
    async execute(_id, params, signal, _update, ctx) {
      return artReply(params.out, () => previewArtwork(params, ctx, signal));
    },
  });
}
