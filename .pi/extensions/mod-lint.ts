import { needsWorld, worldTool } from "../lib/world-tools.ts";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { project, validate } from "../lib/mod-artifacts.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "validate_mod",
    label: "validate mod",
    description:
      "Validate a Resource Pack, compile a TerrariaModder project in isolation or check one world offline. For packs, check images, text replacements, music, sound effects and fonts. Supply world to check the working .wld file and furniture records. This tool does not start the game.",
    promptSnippet:
      "Validate a Resource Pack, a TerrariaModder mod or a selected world",
    promptGuidelines: [
      "Run validate_mod after completing the requested changes and before installation. Supply world to check a selected world.",
    ],
    parameters: Type.Object({
      world: Type.Optional(
        Type.String({
          description:
            "Optional. Required for world projects. Path to project.world.json under modDir. Relative paths start at the workspace root. When supplied, process only the selected world.",
        }),
      ),
      modDir: Type.String({
        description:
          "Player mod directory under your_mods/. Relative paths start at the workspace root.",
      }),
    }),
    async execute(_id, p, signal, _update, ctx) {
      const mod = project(ctx.cwd, p.modDir);
      if (p.world !== undefined)
        return worldTool(ctx, mod, p.world, "validate", signal);
      const missing = needsWorld(mod);
      if (missing) return missing;
      const result = await validate(mod, signal);
      return {
        content: [{ type: "text" as const, text: result.text }],
        details: result,
      };
    },
  });
}
