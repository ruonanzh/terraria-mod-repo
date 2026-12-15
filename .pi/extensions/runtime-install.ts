import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runtime } from "../lib/runtime.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_runtime",
    label: "install runtime",
    description:
      "Recheck prerequisites and provide official installation links for missing software. Does not install software.",
    promptSnippet: "Get setup instructions for missing prerequisites",
    promptGuidelines: [
      "Use install_runtime with the same target when check_runtime reports missing software. It provides guidance only.",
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
