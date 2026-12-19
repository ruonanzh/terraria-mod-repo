import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { readFileSync } from "node:fs";
import { relative, sep } from "node:path";
import { previewMarkdown, runAssetWorker } from "../lib/asset-worker.ts";
import { truncate } from "../lib/tool-output.ts";

export default function register(pi: ExtensionAPI) {
  const id = Type.Integer({ minimum: 1 });
  pi.registerTool({
    name: "find_game_asset",
    label: "Find game asset",
    description:
      "Find Terraria images in vanilla files and Workshop resource packs. Use search with a name, game ID, key or type. Search returns up to 10 results ranked by relevance. Higher scores (0 to 100) indicate closer matches to the query. Use preview with up to 12 ids for a numbered sheet. Both search and preview return an `items` array. Use info with id for dimensions and source. Use extract to save the original-size PNG. Supply the id from search or both source and key. Both info and extract return a single `item`. Use batch with source and either keys or type. Batch returns a `manifest` path. Read the JSON file for the `items` array. Extracted PNGs are cached in the workspace `.preview/` directory. Use `item.png` directly for editing or generation. `item.path` is the original game or Workshop file.",
    promptSnippet:
      "Compare and extract original Terraria and Workshop textures",
    promptGuidelines: [
      "Use find_game_asset search before preview. Preserve the source and returned ID when selecting an image for extraction.",
    ],
    parameters: Type.Object({
      action: Type.Union([
        Type.Literal("search"),
        Type.Literal("preview"),
        Type.Literal("info"),
        Type.Literal("extract"),
        Type.Literal("batch"),
      ]),
      query: Type.Optional(Type.String()),
      source: Type.Optional(
        Type.String({ description: "vanilla or a Workshop item ID as text" }),
      ),
      id: Type.Optional(id),
      ids: Type.Optional(Type.Array(id, { minItems: 1, maxItems: 12 })),
      key: Type.Optional(Type.String()),
      keys: Type.Optional(
        Type.Array(Type.String(), { minItems: 1, maxItems: 200 }),
      ),
      type: Type.Optional(
        Type.String({ description: "File prefix such as Item, NPC or Tiles" }),
      ),
    }),
    async execute(_id, p, signal, _update, ctx) {
      if (
        (p.action === "batch" &&
          (!p.source || (!p.keys?.length && !p.type?.trim()))) ||
        (p.action === "preview" && (!p.ids?.length || p.ids.length > 12)) ||
        (p.action === "info" && !p.id) ||
        (p.action === "extract" && !p.id && !(p.source && p.key))
      )
        throw Error(
          "INVALID_SELECTION: Search first and supply candidate IDs or a source with explicit keys for extraction.",
        );
      const details = await runAssetWorker<{
        status: string;
        next?: string;
        preview?: string;
      }>({ cwd: ctx.cwd, params: p }, signal);
      const body = JSON.stringify(details);
      const text =
        details.status +
        " " +
        truncate(body) +
        (details.preview
          ? "\nUse Markdown in the chat reply. Include both the preview and the separate file link. Use the player's language in the labels. Keep the link targets.\n" +
            previewMarkdown(
              relative(ctx.cwd, details.preview).split(sep).join("/"),
            )
          : "") +
        (details.next ? "\nNEXT: " + details.next : "");
      const content = [
        { type: "text" as const, text },
        ...(details.preview
          ? [
              {
                type: "image" as const,
                data: readFileSync(details.preview).toString("base64"),
                mimeType: "image/png",
              },
            ]
          : []),
      ];
      return { content, details };
    },
  });
}
