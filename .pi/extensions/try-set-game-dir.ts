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
      "Ensure the game directory is recorded (locates it when needed)",
    promptGuidelines: [
      "Use try_set_game_dir when a task needs the game location, such as installing a mod. Use it when you are not sure the paths are recorded or still valid.",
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
