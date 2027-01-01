import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { paths } from "../lib/game-paths.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "set_game_dir",
    label: "set game dir",
    description:
      "Record supplied installation directories after verification. Report fallback paths when detection replaces an invalid directory.",
    promptSnippet: "Record the Terraria installation supplied by the player",
    promptGuidelines: [
      "Use set_game_dir to validate and record gameDir for Terraria.",
      "If set_game_dir reports a fallback, tell the player which directory the tool selected. Use check_game_paths to check that directory before installation.",
    ],
    parameters: Type.Object({
      gameDir: Type.Optional(
        Type.String({
          description:
            "Optional. Terraria installation directory to record. If missing or invalid, check the recorded directory and then Steam libraries.",
        }),
      ),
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
