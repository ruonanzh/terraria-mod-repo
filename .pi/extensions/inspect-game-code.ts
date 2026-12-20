import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

import { maxOffset, validateInspectArgs } from "../lib/inspect-args.ts";
import { inspectionInput, inspect, truncate } from "../lib/decompile.ts";

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_code",
    label: "Inspect game code",
    description:
      "For modder, search the pinned C# sources or check status. For vanilla, use status to check cache coverage. Use dump to rebuild the cache. Use search to find literal text in file paths and lines. Use type to read a type. Use body to read a method body. Vanilla queries rebuild a missing or stale cache. If a rebuild fails, fix the cause and use action=dump to retry.",
    promptSnippet:
      "Search local Terraria code or pinned fork sources and read a type or member",
    promptGuidelines: [
      "For vanilla callers, use inspect_game_api with action=references first. Use inspect_game_code with action=search for text matches and action=body to verify callers. Check action=status for coverage before you interpret empty results.",
      "Use inspect_game_code with the qualified type name if a short name is ambiguous. After a failed rebuild, repeating the same query returns the previous error. Use action=dump after fixing the cause.",
      "For inspect_game_code, zero matches mean the query found nothing in the selected source. Do not conclude that a name is unused outside that scope.",
      "For inspect_game_code, continue only when the result shows Next page. Use the exact offset shown. Do not calculate it from limit.",
      "When inspect_game_code search already shows the requested code and context, use that evidence directly. Avoid paging through an entire file to confirm it.",
    ],
    parameters: Type.Object(
      {
        source: Type.Union([Type.Literal("vanilla"), Type.Literal("modder")]),
        action: Type.Union([
          Type.Literal("status"),
          Type.Literal("dump"),
          Type.Literal("search"),
          Type.Literal("type"),
          Type.Literal("body"),
        ]),
        target: Type.Optional(
          Type.String({
            description:
              "Search requires text. Type and body require a type name.",
          }),
        ),
        member: Type.Optional(
          Type.String({ description: "Member name, required for body" }),
        ),
        limit: Type.Optional(
          Type.Integer({
            minimum: 1,
            maximum: Number.MAX_SAFE_INTEGER,
            description:
              "Maximum matches for search (default 50) or body lines for type and body (default 200). Headers do not count. The 48,000-byte output limit may shorten a page.",
          }),
        ),
        context: Type.Optional(
          Type.Integer({
            minimum: 0,
            maximum: 50,
            description:
              "For search, include this many lines before and after each matching line (default 0). Results include absolute file paths.",
          }),
        ),
        offset: Type.Optional(
          Type.Integer({
            minimum: 0,
            maximum: maxOffset,
            description:
              "Matches to skip for search. Body lines to skip for type or body. Defaults to 0.",
          }),
        ),
      },
      { additionalProperties: false },
    ),
    async execute(_id, q, signal, _update, ctx) {
      validateInspectArgs("code", q);
      const { file, build } = inspectionInput(ctx.cwd, q.source);
      if (!file)
        return {
          content: [
            {
              type: "text" as const,
              text:
                "FAIL: Missing " +
                q.source +
                " assembly.\nNEXT: Run try_set_game_dir for vanilla or install_runtime with target=modder for Core.",
            },
          ],
          details: {},
        };
      try {
        const result = await inspect(ctx.cwd, file, build, q, true, signal);
        return {
          content: [
            {
              type: "text" as const,
              text: truncate(
                "PASS: " + result,
                q.action === "search" ||
                  q.action === "type" ||
                  q.action === "body"
                  ? Infinity
                  : undefined,
              ),
            },
          ],
          details: { source: q.source, build },
        };
      } catch (e) {
        throw Error(
          truncate(
            "CODE_QUERY: Check the target, assembly and .NET SDK. " + String(e),
            64,
          ),
        );
      }
    },
  });
}
