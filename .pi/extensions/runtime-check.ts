import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runtime } from "../lib/runtime.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_runtime",
    label: "check runtime",
    description:
      "Check prerequisites for packs, macOS TerrariaModder builds and the player app or code inspection. Record results for packs and code inspection. A successful build still requires validate_mod.",
    promptSnippet: "Check prerequisites after recording the game directory",
    promptGuidelines: [
      "Use check_runtime with target pack for vanilla, modder for macOS gameplay builds or code for inspection. Check again after setup.",
    ],
    parameters: Type.Object({
      target: Type.Optional(
        Type.Union([
          Type.Literal("pack"),
          Type.Literal("modder"),
          Type.Literal("code"),
        ]),
      ),
    }),
    async execute(_id, p, signal, _update, ctx) {
      const result = await runtime(ctx.cwd, p.target ?? "pack", false);
      return {
        content: [{ type: "text" as const, text: result.text }],
        details: result,
      };
    },
  });
}
