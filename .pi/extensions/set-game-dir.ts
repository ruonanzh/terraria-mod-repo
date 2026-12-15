import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { paths } from "../lib/game-paths.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "set_game_dir",
    label: "set game dir",
    description:
      "Record supplied installation directories after verification. Report fallback paths when detection replaces an invalid directory.",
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
