import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { worldPaths } from "../../tools/world/paths.ts";
import {
  findBoundMod,
  modFile,
  portablePath,
} from "../lib/art-tool-files.ts";
import { markdownPath } from "../lib/asset-worker.ts";
import { worldEditorLink } from "../../tools/world/delivery.ts";
import type { worldPreview } from "../../tools/world/view.ts";
import { runWorldProcess } from "../lib/world-process.ts";

type RenderedView = Omit<Awaited<ReturnType<typeof worldPreview>>, "png"> & {
  png: string;
  missing?: string[];
};

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "view_world",
    label: "View world",
    description:
      "Render a Terraria world as a PNG without starting the game. Use map mode for terrain and layout. Use texture mode for buildings, furniture and decorations with game textures. Texture previews use approximate lighting and static sprites. Supply x and y to center the view.",
    promptSnippet: "View a world map or an offline game texture preview",
    promptGuidelines: [
      "Use view_world in map mode to inspect terrain and layout. Use texture mode to inspect the appearance of buildings, furniture and decorations.",
    ],
    parameters: Type.Object({
      world: Type.String({
        description:
          "Path to the selected project.world.json. Relative paths start at the workspace root.",
      }),
      mode: Type.Optional(
        Type.Union([Type.Literal("map"), Type.Literal("texture")], {
          description: "Optional. Defaults to map. Without coordinates, map shows the whole world and texture shows the spawn area.",
        }),
      ),
      fullBright: Type.Optional(
        Type.Boolean({
          description:
            "Optional. For mode=texture only. Show textures at full brightness without simulated lighting. Defaults to false.",
        }),
      ),
      out: Type.Optional(
        Type.String({
          description:
            "Optional. Workspace-relative PNG output path. Save the rendered image for reuse in previews, Mod Pages or chat.",
        }),
      ),
      x: Type.Optional(
        Type.Integer({ minimum: 0, description: "Optional. Center tile X coordinate. Supply x and y together." }),
      ),
      y: Type.Optional(
        Type.Integer({ minimum: 0, description: "Optional. Center tile Y coordinate. Supply x and y together." }),
      ),
      width: Type.Optional(
        Type.Integer({
          minimum: 1,
          description:
            "Optional. View width in tiles. Requires x and y in map mode. Defaults to 600 in map mode and 100 in texture mode for a centered view.",
        }),
      ),
      height: Type.Optional(
        Type.Integer({
          minimum: 1,
          description:
            "Optional. View height in tiles. Requires x and y in map mode. Defaults to 360 in map mode and 60 in texture mode for a centered view.",
        }),
      ),
    }),
    async execute(_id, args, signal, _update, ctx) {
      const {
        file: manifest,
        root,
        workspace,
      } = worldPaths(args.world, ctx.cwd);
      if (args.out !== undefined) findBoundMod(ctx, workspace, { modDir: portablePath(workspace, root) });
      const target =
        args.out === undefined
          ? undefined
          : modFile(workspace, root, args.out, ".png");
      const { png, output, saved, chat, ...bounds }: RenderedView = JSON.parse(
        await runWorldProcess(ctx.cwd, { action: "view", args }, signal),
      );
      const { x, y, width, height } = bounds;
      const texture = args.mode === "texture";
      const lines = [
        `PASS World ${texture ? "texture preview" : "map"} with top-left tile (${x}, ${y}), ${width} x ${height} tiles.`,
      ];
      if (saved) lines.push(`Saved PNG: ${saved.width} x ${saved.height} pixels.`);
      lines.push(`Chat preview: ${chat.width} x ${chat.height} pixels.`);
      if (texture) {
        lines.push(args.fullBright
          ? "NOTE: Static preview at full brightness. Some overlays and particle effects may be missing."
          : "NOTE: Static preview with approximate lighting. Some overlays and particle effects may be missing.");
        if (bounds.missing?.length)
          lines.push("NOTE: Some textures are unavailable.\n" + bounds.missing.join("\n"));
      }
      lines.push(worldEditorLink(workspace, manifest));
      if (target && output) {
        lines.push(`[World PNG](${markdownPath(output)})`);
        lines.push("Include this preview in the finished Mod Page.");
        if (output !== portablePath(workspace, target)) {
          lines.push(`NOTE: OUTPUT_CONFLICT. Renamed to ${output}.`);
        }
      }
      return {
        content: [
          {
            type: "text",
            text: lines.join("\n\n"),
          },
          {
            type: "image",
            data: png,
            mimeType: "image/png",
          },
        ],
        details: output ? { ...bounds, output } : bounds,
      };
    },
  });
}
