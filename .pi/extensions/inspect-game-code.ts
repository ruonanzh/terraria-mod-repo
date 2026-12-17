import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { readPaths } from "../lib/game-paths.ts";
import { inspect, truncate } from "../lib/decompile.ts";

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_code",
    label: "Inspect game code",
    description:
      "Use status to check cache coverage. Use dump to rebuild the cache. Use search to find literal text in file paths and lines. Use type to read a type. Use body to read a method body. Queries rebuild missing or stale local caches.",
    promptSnippet:
      "Search local Terraria or tModLoader code and read a type or member",
    promptGuidelines: [
      "Use inspect_game_code with action=search to find possible callers. Use action=body to check each candidate method. Check action=status for coverage before you interpret empty results.",
      "Use inspect_game_code with the qualified type name if a short name is ambiguous. The tool rebuilds stale caches automatically.",
    ],
    parameters: Type.Object({
      source: Type.Union([Type.Literal("vanilla"), Type.Literal("tml")]),
      action: Type.Union([
        Type.Literal("status"),
        Type.Literal("dump"),
        Type.Literal("search"),
        Type.Literal("type"),
        Type.Literal("body"),
      ]),
      target: Type.Optional(
        Type.String({
          description: "Search text or fully qualified type name",
        }),
      ),
      member: Type.Optional(
        Type.String({ description: "Member name, required for body" }),
      ),
      limit: Type.Optional(
        Type.Integer({
          minimum: 1,
          maximum: 500,
          description: "Maximum search hits. The default is 50. The body action has a separate limit of 20 matching blocks.",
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
          description: "Lines to skip for type or body",
        }),
      ),
    }),
    async execute(_id, q, signal, _update, ctx) {
      const p = readPaths(ctx.cwd);
      const [file, build] =
        q.source === "tml"
          ? [p.tmlAssembly, p.tmlBuild]
          : [
              p.gameAssembly,
              [p.gameBuild, p.gameVersion].filter(Boolean).join(" ") ||
                undefined,
            ];
      if (!file)
        return {
          content: [
            {
              type: "text" as const,
              text:
                "FAIL: Missing " +
                q.source +
                " assembly.\nNEXT: Follow the setup-workspace skill to locate the installation.",
            },
          ],
          details: {},
        };
      try {
        const result = await inspect(ctx.cwd, file, build, q, true, signal);
        return {
          content: [
            { type: "text" as const, text: truncate("PASS: " + result) },
          ],
          details: { source: q.source, build },
        };
      } catch (e) {
        throw Error(
          "CODE_QUERY: Check the target, assembly and .NET SDK. " +
            truncate(String(e), 64),
        );
      }
    },
  });
}
