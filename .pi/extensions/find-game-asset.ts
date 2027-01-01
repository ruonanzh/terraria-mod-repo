import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { readFileSync } from "node:fs";
import { relative, sep } from "node:path";
import { previewMarkdown, runAssetWorker } from "../lib/asset-worker.ts";
import { truncate } from "../lib/tool-output.ts";

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "find_game_asset",
    label: "Find game asset",
    description:
      "Find, compare and extract Terraria images from vanilla files and Workshop resource packs. Search by name, game ID, key or type. Search returns up to 10 matches ranked by relevance. Higher scores (0 to 100) indicate closer matches. Preview compares selected textures or browses a texture type. Use singleFrame to compare one representative frame from each sprite sheet. Both info and extract return the original-size PNG path, dimensions, source and known frame layout. Reuse item.png when available. Batch returns a manifest of extracted images. Extracted PNGs are cached in the workspace `.preview/` directory. Use `item.png` for editing. `item.path` is the original game or Workshop file.",
    promptSnippet:
      "Compare and extract original Terraria and Workshop textures",
    promptGuidelines: [
      "Use find_game_asset directly with known resource keys. Search by name or browse a texture type with preview.",
    ],
    parameters: Type.Object({
      action: Type.Union([
        Type.Literal("search"),
        Type.Literal("preview"),
        Type.Literal("info"),
        Type.Literal("extract"),
        Type.Literal("batch"),
      ]),
      query: Type.Optional(
        Type.String({
          description:
            "Optional. For search only. Search by name, game ID or resource key.",
        }),
      ),
      source: Type.Optional(
        Type.String({
          description:
            "Optional. Defaults to vanilla. Supply a Workshop item ID as text to use that resource pack.",
        }),
      ),
      key: Type.Optional(
        Type.String({
          description:
            "Optional. Required for info and extract. Resource key without the file extension.",
        }),
      ),
      keys: Type.Optional(
        Type.Array(Type.String(), {
          minItems: 1,
          maxItems: 200,
          description:
            "Optional. For preview and batch only. Supply up to 200 resource keys. Takes priority over type. Preview preserves the supplied order.",
        }),
      ),
      singleFrame: Type.Optional(
        Type.Boolean({
          description:
            "Optional. Defaults to false. For preview only. Show one representative frame from each sprite sheet. Show the complete image when frame information is unavailable.",
        }),
      ),
      offset: Type.Optional(
        Type.Integer({
          minimum: 0,
          description:
            "Optional. For preview only. Number of textures to skip. Defaults to 0.",
        }),
      ),
      type: Type.Optional(
        Type.String({
          description:
            "Optional. For search, preview and batch. Texture category such as Item, NPC, Player_Hair or Armor_Head. Required for preview and batch without keys.",
        }),
      ),
    }),
    async execute(_id, p, signal, _update, ctx) {
      if (p.action === "batch" && !p.keys?.length && !p.type?.trim())
        throw Error("INVALID_SELECTION: Batch requires keys or type.");
      if (p.action === "preview" && !p.keys?.length && !p.type?.trim())
        throw Error("INVALID_SELECTION: Preview requires keys or type.");
      if (p.action === "info" && !p.key)
        throw Error("INVALID_SELECTION: Info requires key.");
      if (p.action === "extract" && !p.key)
        throw Error("INVALID_SELECTION: Extract requires key.");
      const details = await runAssetWorker<{
        status: string;
        text?: string;
        next?: string;
        preview?: string;
        items?: {
          key?: string;
          missing?: string;
          error?: string;
          previewRect?: number[];
        }[];
        total?: number;
        offset?: number;
        nextOffset?: number;
        keyFormat?: string;
        success?: number;
        missing?: number;
        failed?: number;
      }>({ cwd: ctx.cwd, params: p }, signal);
      if (details.text)
        return { content: [{ type: "text" as const, text: details.text }], details };
      let body = JSON.stringify(details);
      if (p.action === "preview") {
        const items = details.items ?? [];
        const offset = details.offset ?? 0;
        body = JSON.stringify({
          source: p.source ?? "vanilla",
          type: p.type,
          offset,
          total: details.total,
          success: details.success,
          missing: details.missing,
          failed: details.failed,
          singleFrame: p.singleFrame ?? false,
          cropped: p.singleFrame
            ? items.filter((i) => i.previewRect).length
            : undefined,
          keyFormat: details.keyFormat,
          keys: details.keyFormat
            ? undefined
            : items.map((i) => i.key ?? i.missing),
          nextOffset: details.nextOffset,
        });
      }
      const text =
        details.status +
        " " +
        truncate(body) +
        (details.preview
          ? "\n" +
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
