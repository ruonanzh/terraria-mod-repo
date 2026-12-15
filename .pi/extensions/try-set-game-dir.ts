import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { paths } from "../lib/game-paths.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "try_set_game_dir",
    label: "try set game dir",
    description:
      "Discover Terraria and optional tModLoader across Steam libraries. Record paths in workspace state.",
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
