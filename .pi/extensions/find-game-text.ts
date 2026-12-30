import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { findGameText } from "../lib/game-text.ts";
import { truncate } from "../lib/tool-output.ts";

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "find_game_text",
    label: "Find game text",
    description:
      "Search the installed Terraria language files by key or text. Return matching keys and localized text. Show the raw template when it contains a text reference. Mark English fallback values. This read-only tool does not include Resource Pack overrides.",
    promptSnippet: "Find original Terraria text and language keys.",
    promptGuidelines: [
      "Use find_game_text to identify a label, tooltip or dialogue line before replacing it.",
    ],
    parameters: Type.Object({
      query: Type.String({
        description: "A language key, visible text or part of either.",
      }),
      language: Type.Optional(
        Type.String({
          description:
            "Optional. A game language code such as en-US, zh-Hans or zh-Hant. Defaults to en-US and zh-Hans.",
        }),
      ),
      offset: Type.Optional(
        Type.Integer({
          minimum: 0,
          description:
            "Optional. Start at this zero-based match index. Defaults to 0. Use the returned next_offset for more results.",
        }),
      ),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const { text, ...details } = await findGameText(ctx.cwd, params, signal);
      return {
        content: [{ type: "text" as const, text: truncate(text) }],
        details,
      };
    },
  });
}
