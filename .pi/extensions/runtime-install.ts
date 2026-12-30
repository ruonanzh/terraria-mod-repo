import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runtime } from "../lib/runtime.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_runtime",
    label: "install runtime",
    description:
      "Recheck prerequisites and report missing components. For code inspection, check the .NET runtime and bundled probe. Only target=modder downloads verified sources and Harmony and builds Core on macOS. This target also creates or repairs TerrariaModder.app. Set copyLegacySaves only when the player explicitly requests a copy of old progress into an empty player directory.",
    promptSnippet: "Check prerequisites or prepare TerrariaModder on macOS",
    promptGuidelines: [
      "Use install_runtime with the same target for setup guidance. Use target=modder to prepare TerrariaModder for code mods or world preset installation.",
    ],
    parameters: Type.Object({
      copyLegacySaves: Type.Optional(
        Type.Boolean({
          description:
            "Optional. Copy old saves for target=modder. Defaults to false.",
        }),
      ),
      target: Type.Optional(
        Type.Union([
          Type.Literal("pack"),
          Type.Literal("modder"),
          Type.Literal("code"),
        ]),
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
        undefined,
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
