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
    promptGuidelines: [
      "Use inspect_game_api for known types. Select vanilla for Terraria or tml for tModLoader.",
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
          description: "Result limit, default 50",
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
                " assembly.\nNEXT: Run setup-workspace to locate the installation.",
            },
          ],
          details: {},
        };
      try {
        const result = await inspect(ctx.cwd, file, build, q, false, signal);
        return {
          content: [
            { type: "text" as const, text: truncate("PASS: " + result) },
          ],
          details: { source: q.source, build },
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
