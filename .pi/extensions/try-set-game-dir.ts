import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { paths } from "../lib/game-paths.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "try_set_game_dir",
    label: "try set game dir",
    description:
      "Discover Terraria and optional tModLoader across Steam libraries. Record paths in workspace state.",
    promptSnippet:
      "Check recorded game directories and save changes after discovery",
    promptGuidelines: [
      "Use try_set_game_dir when a task requires the game directory, for example during mod installation. Use try_set_game_dir if recorded paths might be missing or outdated.",
      "try_set_game_dir takes no arguments. It checks the recorded paths or locates and records them. You do not have to find the path yourself.",
    ],
    parameters: Type.Object({}),
    async execute(_id, p, signal, _update, ctx) {
      const result = paths(ctx.cwd, "auto", p);
      return {
        content: [{ type: "text" as const, text: result.text }],
        details: result,
      };
    },
  });
}
