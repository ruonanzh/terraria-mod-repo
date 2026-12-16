import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { paths } from "../lib/game-paths.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "set_game_dir",
    label: "set game dir",
    description:
      "Record supplied installation directories after verification. Report fallback paths when detection replaces an invalid directory.",
    promptSnippet:
      "Record the Terraria or tModLoader installation supplied by the player",
    promptGuidelines: [
      "Use set_game_dir to validate and record gameDir for Terraria or tmlDir for tModLoader.",
      "If set_game_dir reports a fallback, tell the player which directory the tool selected. Use check_game_paths to check that directory before installation.",
    ],
    parameters: Type.Object({
      gameDir: Type.Optional(Type.String()),
      tmlDir: Type.Optional(Type.String()),
    }),
    async execute(_id, p, signal, _update, ctx) {
      const result = paths(ctx.cwd, "set", p);
      return {
        content: [{ type: "text" as const, text: result.text }],
        details: result,
      };
    },
  });
}
