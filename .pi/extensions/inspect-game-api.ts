import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

import { maxOffset, validateInspectArgs } from "../lib/inspect-args.ts";
import { inspectionInput, inspect, truncate } from "../lib/decompile.ts";

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_api",
    label: "Inspect game API",
    description:
      "Read full member signatures with search or members. For vanilla Terraria, also find static IL references, decompile C#, read IL or find string literals. Each query reads one assembly without running game code or building a full cache.",
    promptSnippet:
      "Find Terraria and Core signatures or trace static references in Terraria.",
    promptGuidelines: [
      "Call inspect_game_api before using an unfamiliar type or member. Use search with a short substring. Then use members with the declaring type as target.",
      "Use inspect_game_api for IL, string literals or a known type without building a full cache.",
      "For inspect_game_api, zero matches mean the query found nothing in the selected source. Do not conclude that a name is unused outside that scope.",
      "Use inspect_game_api with action=references for vanilla callers, constructor calls, field reads or writes, property accesses, field addresses and method pointers. Pass the full declaring type as target and the member name separately.",
      "For inspect_game_api references, groups_returned counts groups. sites_returned counts IL instructions on this page. Reflection, dynamic dispatch and indirect calls may be missed. Zero references do not prove a member is unused. Inspect caller implementations before inferring behavior.",
      "For inspect_game_api, continue only when the result shows Next page. Use the exact offset shown. Do not calculate it from limit.",
      "When inspect_game_api references already lists the requested IL offsets, use them directly. Do not page through an entire method just to confirm those offsets.",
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
          Type.Literal("references"),
        ]),
        target: Type.Optional(
          Type.String({
            description:
              "Optional search text for search or strings. A type name is required for members, decompile and il. For references, supply the full declaring type name.",
          }),
        ),
        member: Type.Optional(
          Type.String({
            description:
              "Optional member name for decompile or il. Required for references. Use the member name without parameters, .ctor for constructors or the property name for accessors.",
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
            {
              description:
                "For references only. Use all (default), call, read, write, address or method_ref.",
            },
          ),
        ),
        limit: Type.Optional(
          Type.Integer({
            minimum: 1,
            maximum: Number.MAX_SAFE_INTEGER,
            description:
              "Maximum matches for search or strings, groups for references, or body lines for members, decompile or il. Headers do not count. Defaults to 200. The 48,000-byte output limit may shorten a page.",
          }),
        ),
        offset: Type.Optional(
          Type.Integer({
            minimum: 0,
            maximum: maxOffset,
            description:
              "Matches to skip for search or strings, groups for references, or body lines for members, decompile or il. Defaults to 0.",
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
              {
                type: "text" as const,
                text: truncate("PASS: " + result, Infinity),
              },
            ],
            details,
          };
        }
        const target = q.target ?? "";
        if ("missingReference" in result) {
          return {
            content: [
              {
                type: "text" as const,
                text: truncate(
                  `FAIL: No matching member: ${target}.${q.member}.\nNEXT: Check the declaring type and member with search or members.`,
                ),
              },
            ],
            details: {
              ...details,
              target,
              member: q.member,
              ok: false,
              reason: "NO_MATCH",
            },
          };
        }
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
        if (e instanceof Error && e.message.startsWith("INVALID_ARGUMENT:")) {
          e.message = truncate(e.message, Infinity);
          throw e;
        }
        throw Error(
          truncate(
            "CODE_QUERY: Check the target, assembly and .NET SDK. " + String(e),
            12,
          ),
        );
      }
    },
  });
}
