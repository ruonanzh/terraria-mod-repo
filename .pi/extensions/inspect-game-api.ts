import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type, type TSchema } from "typebox";
import { inspectorOutputSchema } from "../../vendor/csharp-game-inspector/lib/structured.ts";
import { maxOffset } from "../lib/inspect-args.ts";
import { inspectApi } from "../lib/decompile.ts";

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_api",
    label: "Inspect game API",
    description:
      "Inspect Terraria.exe or TerrariaModder.Core.dll without running game code. Find signatures, callers, direct calls, derived types and overrides. Read C#, IL and string literals.",
    promptSnippet: "Inspect Terraria or Core symbols and implementations",
    promptGuidelines: [
      "Use inspect_game_api for a known symbol or method. Select source=modder for Core.",
      "For relationships or paginated queries with inspect_game_api, follow the game-inspector skill. Each query scans one source.",
    ],
    outputSchema: inspectorOutputSchema as TSchema,
    parameters: Type.Object(
      {
        source: Type.Optional(
          Type.Union([Type.Literal("vanilla"), Type.Literal("modder")], {
            description:
              "Optional. Defaults to vanilla for Terraria.exe. Use modder for TerrariaModder.Core.dll.",
          }),
        ),
        action: Type.Union(
          [
            Type.Literal("search"),
            Type.Literal("members"),
            Type.Literal("decompile"),
            Type.Literal("il"),
            Type.Literal("strings"),
            Type.Literal("references"),
            Type.Literal("callees"),
            Type.Literal("derived"),
          ],
          {
            description:
              "Use search or members for signatures, references for callers and accesses, callees for direct calls, and derived for subtypes or overrides. Use decompile for C#, il for instructions and strings for literals.",
          },
        ),
        target: Type.Optional(
          Type.String({
            description:
              "Optional for search and strings. Leave it out to browse. For other actions, use the exact full type name.",
          }),
        ),
        member: Type.Optional(
          Type.String({
            description:
              "Required for references and callees. Optional for derived, decompile and il. Use the member name without parameters.",
          }),
        ),
        access: Type.Optional(
          Type.Union(
            [
              Type.Literal("all"),
              Type.Literal("call"),
              Type.Literal("read"),
              Type.Literal("write"),
              Type.Literal("address"),
              Type.Literal("method_ref"),
            ],
            { description: "Optional. For references only. Defaults to all." },
          ),
        ),
        limit: Type.Optional(
          Type.Integer({
            minimum: 1,
            maximum: Number.MAX_SAFE_INTEGER,
            description:
              "Optional. Defaults to 400. Counts matches, relationship groups or fragments, derived rows or body lines. A page can end early.",
          }),
        ),
        offset: Type.Optional(
          Type.Integer({
            minimum: 0,
            maximum: maxOffset,
            description:
              "Optional. Defaults to 0. Continue with the returned next_offset.",
          }),
        ),
      },
      { additionalProperties: false },
    ),
    execute: (_id, q, signal, _update, ctx) => inspectApi(ctx.cwd, q, signal),
  });
}
