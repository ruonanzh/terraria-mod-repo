import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runtime } from "../lib/runtime.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_runtime",
    label: "install runtime",
    description:
      "This tool checks prerequisites again. It saves the result in workspace state. It gives setup instructions for missing prerequisites. It does not install software.",
    promptSnippet: "Get setup instructions for missing prerequisites",
    promptGuidelines: [
      "Use install_runtime with the same target when check_runtime reports missing software. It records the check result and gives setup instructions.",
    ],
    parameters: Type.Object({
      target: Type.Optional(
        Type.Union([
          Type.Literal("pack"),
          Type.Literal("tml"),
          Type.Literal("code"),
        ]),
      ),
    }),
    async execute(_id, p, signal, _update, ctx) {
      const result = await runtime(ctx.cwd, p.target ?? "pack", true);
      return {
        content: [{ type: "text" as const, text: result.text }],
        details: result,
      };
    },
  });
}
