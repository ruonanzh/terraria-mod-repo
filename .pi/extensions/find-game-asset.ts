import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { readFileSync } from "node:fs";
import { runAssetWorker } from "../lib/asset-worker.ts";

export default function register(pi: ExtensionAPI) {
  const id = Type.Integer({ minimum: 1 });
  pi.registerTool({
    name: "find_game_asset",
    label: "Find game asset",
    description:
      "Find Terraria images in vanilla files and Workshop resource packs. Use search with a name, game ID, key or type. Use preview with ids for a numbered sheet. Use info with id for dimensions and source. Use extract with id or source and key for the original size PNG. Use batch with source and either keys or type.",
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
      page: Type.Optional(id),
      pageSize: Type.Optional(Type.Integer({ minimum: 1, maximum: 25 })),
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
        (Buffer.byteLength(body) > 48000
          ? Buffer.from(body).subarray(0, 47000).toString() + " ... [truncated]"
          : body) +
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
