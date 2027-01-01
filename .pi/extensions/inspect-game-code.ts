import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type, type TSchema } from "typebox";
import { inspectorOutputSchema } from "../../vendor/csharp-game-inspector/lib/structured.ts";
import { maxOffset } from "../lib/inspect-args.ts";
import { inspectCode } from "../lib/decompile.ts";

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_code",
    label: "Inspect game code",
    description:
      "Search Terraria source with context or read a type or method. Vanilla queries rebuild a missing or stale dump as needed. For modder, search the pinned fork source directly or check its status.",
    promptSnippet: "Search Terraria or the pinned TerrariaModder source",
    promptGuidelines: [
      "Use inspect_game_code for source text across files. For a known method, prefer inspect_game_api with action=decompile.",
      "For inspect_game_code pagination and coverage, follow the game-inspector skill. Use source=modder only with status or search.",
    ],
    outputSchema: inspectorOutputSchema as TSchema,
    parameters: Type.Object(
      {
        source: Type.Optional(
          Type.Union([Type.Literal("vanilla"), Type.Literal("modder")], {
            description:
              "Optional. Defaults to vanilla for Terraria.exe. Use modder for the pinned fork source.",
          }),
        ),
        action: Type.Union(
          [
            Type.Literal("status"),
            Type.Literal("dump"),
            Type.Literal("search"),
            Type.Literal("type"),
            Type.Literal("body"),
          ],
          {
            description:
              "Use status to check coverage or search to find text in paths and lines. For vanilla, use type or body to read code and dump to prepare the cache.",
          },
        ),
        target: Type.Optional(
          Type.String({
            description:
              "Required for search, type and body. Use literal text for search or a type name for type and body.",
          }),
        ),
        member: Type.Optional(
          Type.String({
            description:
              "Required for body. Use the method name without parameters.",
          }),
        ),
        limit: Type.Optional(
          Type.Integer({
            minimum: 1,
            maximum: Number.MAX_SAFE_INTEGER,
            description:
              "Optional. Defaults to 50 matches for search or 200 body lines for type and body. A page can end early.",
          }),
        ),
        context: Type.Optional(
          Type.Integer({
            minimum: 0,
            maximum: 50,
            description:
              "Optional. For search, include 0 to 50 lines before and after a match. Defaults to 0.",
          }),
        ),
        offset: Type.Optional(
          Type.Integer({
            minimum: 0,
            maximum: maxOffset,
            description:
              "Optional. For search, type and body only. Defaults to 0. Continue with the returned next_offset.",
          }),
        ),
        force: Type.Optional(
          Type.Boolean({
            description:
              "Optional. For vanilla dump only. Set to true to rebuild a current cache. Defaults to false.",
          }),
        ),
      },
      { additionalProperties: false },
    ),
    execute: (_id, q, signal, onUpdate, ctx) =>
      inspectCode(ctx.cwd, q, signal, onUpdate),
  });
}
