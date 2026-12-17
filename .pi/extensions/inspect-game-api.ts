import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { readPaths } from "../lib/game-paths.ts";
import { inspect, truncate } from "../lib/decompile.ts";

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_api",
    label: "Inspect game API",
    description:
      "Read an assembly directly. Search names, list members, decompile C#, read IL or find string literals without building a full cache.",
    promptSnippet:
      "Search Terraria or tModLoader for type and member names before writing code",
    promptGuidelines: [
      "Call inspect_game_api before using an unfamiliar type or member. Use search with a short substring. Then use members with the declaring type as target.",
      "Use inspect_game_api for IL, string literals or a known type without building a full cache.",
    ],
    parameters: Type.Object({
      source: Type.Union([Type.Literal("vanilla"), Type.Literal("tml")]),
      action: Type.Union([
        Type.Literal("search"),
        Type.Literal("members"),
        Type.Literal("decompile"),
        Type.Literal("il"),
        Type.Literal("strings"),
      ]),
      target: Type.Optional(
        Type.String({
          description: "Search text or fully qualified type name",
        }),
      ),
      member: Type.Optional(Type.String({ description: "Member name" })),
      limit: Type.Optional(
        Type.Integer({
          minimum: 1,
          maximum: 500,
          description: "Maximum output lines including headers. Defaults to 50.",
        }),
      ),
      offset: Type.Optional(
        Type.Integer({
          minimum: 0,
          description: "Matches to skip for search or strings",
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
        const result = await inspect(ctx.cwd, file, build, q, false, signal);
        const details = { source: q.source, build };
        if (typeof result === "string") {
          return {
            content: [
              { type: "text" as const, text: truncate("PASS: " + result) },
            ],
            details,
          };
        }
        const target = q.target ?? "";
        const hints = result.suggestions.map((s) => `Did you mean: ${s}`);
        const lines = result.emptyList
          ? [`PASS: ${result.label}`, "Matches: 0", `Target: ${target}`, ...hints]
          : [
              `FAIL: nothing matched "${target}" in ${result.label}.`,
              ...hints,
              "NEXT: Check the spelling of target. For a search, try a shorter substring.",
            ];
        return {
          content: [{ type: "text" as const, text: truncate(lines.join("\n")) }],
          details: result.emptyList
            ? { ...details, target, ok: true, matches: 0 }
            : { ...details, target, ok: false, reason: "NO_MATCH" },
        };
      } catch (e) {
        throw Error(
          "CODE_QUERY: Check the target, assembly and .NET SDK. " +
            truncate(String(e), 12),
        );
      }
    },
  });
}
