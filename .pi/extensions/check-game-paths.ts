import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { paths } from "../lib/game-paths.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_game_paths",
    label: "check game paths",
    description:
      "Verify recorded or supplied game paths and check isolated directories for target=modder without scanning Steam or writing state.",
    promptSnippet: "Check game and mod paths without scanning or writing",
    promptGuidelines: [
      "Use check_game_paths to check a path from the player or a recorded path. The tool does not scan Steam libraries or change workspace state.",
      "check_game_paths does not write .gamer-agent.local.json. Use set_game_dir to record a directory from the player. Use try_set_game_dir for automatic discovery.",
    ],
    parameters: Type.Object({
      target: Type.Optional(
        Type.Union([Type.Literal("pack"), Type.Literal("modder")], {
          description:
            "Optional. Defaults to pack. Use modder to also check the isolated TerrariaModder directories.",
        }),
      ),
      gameDir: Type.Optional(
        Type.String({
          description:
            "Optional. Terraria installation directory. Defaults to the recorded directory.",
        }),
      ),
    }),
    async execute(_id, p, signal, _update, ctx) {
      const result = paths(ctx.cwd, "check", p);
      if (result.ok && p.target === "modder") {
        const { labPaths } = await import("../lib/modder-run.ts");
        result.text += "\n" + JSON.stringify(labPaths());
      }
      return {
        content: [{ type: "text" as const, text: result.text }],
        details: result,
      };
    },
  });
}
