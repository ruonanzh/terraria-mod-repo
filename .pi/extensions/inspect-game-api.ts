import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

import { maxOffset, validateInspectArgs } from "../lib/inspect-args.ts";
import { inspectionInput, inspect, truncate } from "../lib/decompile.ts";

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_api",
    label: "Inspect game API",
    description:
      "Read Terraria or the prepared Core assembly directly. For Core, use search or members. Search names, list members, decompile C#, read IL or find string literals without building a full cache.",
    promptSnippet:
      "Search Terraria or TerrariaModder Core for type and member names before writing code",
    promptGuidelines: [
      "Call inspect_game_api before using an unfamiliar type or member. Use search with a short substring. Then use members with the declaring type as target.",
      "Use inspect_game_api for IL, string literals or a known type without building a full cache.",
      "For inspect_game_api, zero matches mean the query found nothing in the selected source. Do not conclude that a name is unused outside that scope.",
    ],
    parameters: Type.Object(
      {
        source: Type.Union([Type.Literal("vanilla"), Type.Literal("modder")]),
        action: Type.Union([
          Type.Literal("search"),
          Type.Literal("members"),
          Type.Literal("decompile"),
          Type.Literal("il"),
          Type.Literal("strings"),
        ]),
        target: Type.Optional(
          Type.String({
            description:
              "Optional search text for search or strings. A type name is required for members, decompile and il.",
          }),
        ),
        member: Type.Optional(
          Type.String({
            description: "Optional member name for decompile or il.",
          }),
        ),
        limit: Type.Optional(
          Type.Integer({
            minimum: 1,
            maximum: 500,
            description:
              "Maximum matches for search or strings. For other actions, maximum output lines including headers. Defaults to 50.",
          }),
        ),
        offset: Type.Optional(
          Type.Integer({
            minimum: 0,
            maximum: maxOffset,
            description: "Matches to skip for search or strings",
          }),
        ),
      },
      { additionalProperties: false },
    ),
    async execute(_id, q, signal, _update, ctx) {
      validateInspectArgs("api", q);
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
          ? [
              `PASS: ${result.label}`,
              "Matches: 0",
              `Target: ${target}`,
              ...hints,
            ]
          : [
              `FAIL: nothing matched "${target}" in ${result.label}.`,
              ...hints,
              "NEXT: Check the spelling of target. For a search, try a shorter substring.",
            ];
        return {
          content: [
            { type: "text" as const, text: truncate(lines.join("\n")) },
          ],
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
