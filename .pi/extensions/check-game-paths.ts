import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { paths } from "../lib/game-paths.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_game_paths",
    label: "check game paths",
    description:
      "Verify recorded or supplied game paths without scanning Steam or writing state.",
    parameters: Type.Object({
      gameDir: Type.Optional(Type.String()),
      tmlDir: Type.Optional(Type.String()),
    }),
    async execute(_id, p, signal, _update, ctx) {
      const result = paths(ctx.cwd, "check", p);
      return {
        content: [{ type: "text" as const, text: result.text }],
        details: result,
      };
    },
  });
}
