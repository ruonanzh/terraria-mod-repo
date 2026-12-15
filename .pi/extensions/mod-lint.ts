import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { project, validate } from "../lib/mod-artifacts.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "validate_mod",
    label: "validate mod",
    description:
      "Validate the bound project. Compile tModLoader sources in isolation and record artifact hashes under obj.",
    promptSnippet:
      "Check a vanilla pack or build a tModLoader mod in isolation",
    promptGuidelines: [
      "Run validate_mod on the mod directory before install_mod.",
    ],
    parameters: Type.Object({
      modDir: Type.String({
        description:
          "Player mod directory under your_mods/. Relative paths start at the workspace root.",
      }),
    }),
    async execute(_id, p, signal, _update, ctx) {
      const mod = project(ctx.cwd, p.modDir);
      const result = await validate(mod, signal);
      return {
        content: [{ type: "text" as const, text: result.text }],
        details: result,
      };
    },
  });
}
