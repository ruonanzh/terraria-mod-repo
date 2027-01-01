import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runtime } from "../lib/runtime.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_runtime",
    label: "install runtime",
    description:
      "Recheck the bundled tools and report missing components. Only target=modder downloads verified sources and Harmony, builds Core and creates or repairs TerrariaModder.app on macOS. No system .NET SDK is required. Set copyLegacySaves only when the player explicitly requests a copy of old progress into an empty player directory.",
    promptSnippet: "Check prerequisites or prepare TerrariaModder on macOS",
    promptGuidelines: [
      "Use install_runtime with target=modder to prepare or repair TerrariaModder on macOS.",
    ],
    parameters: Type.Object({
      copyLegacySaves: Type.Optional(
        Type.Boolean({
          description:
            "Optional. Copy old saves for target=modder. Defaults to false.",
        }),
      ),
      target: Type.Optional(
        Type.Union(
          [
            Type.Literal("pack"),
            Type.Literal("modder"),
            Type.Literal("code"),
          ],
          {
            description:
              "Optional. Defaults to pack. Use modder to install or repair TerrariaModder on macOS. Pack and code only check prerequisites.",
          },
        ),
      ),
    }),
    async execute(_id, p, signal, _update, ctx) {
      if (p.copyLegacySaves && p.target !== "modder")
        throw Error(
          "INVALID_TARGET: Use copyLegacySaves only with target=modder.",
        );
      const result = await runtime(
        ctx.cwd,
        p.target ?? "pack",
        true,
        p.copyLegacySaves,
        signal,
      );
      return {
        content: [{ type: "text" as const, text: result.text }],
        details: result,
      };
    },
  });
}
