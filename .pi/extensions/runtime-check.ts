import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runtime } from "../lib/runtime.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_runtime",
    label: "check runtime",
    description:
      "Check Resource Pack tools, TerrariaModder on macOS or C# inspection. Use the tools bundled with Pi Desktop and this workspace. Use validate_mod to check the build.",
    promptSnippet: "Check prerequisites after recording the game directory",
    promptGuidelines: [
      "Use check_runtime with target=pack for Resource Pack tools, target=modder for TerrariaModder or target=code for inspection. Check again after setup.",
    ],
    parameters: Type.Object({
      target: Type.Optional(
        Type.Union(
          [
            Type.Literal("pack"),
            Type.Literal("modder"),
            Type.Literal("code"),
          ],
          {
            description:
              "Optional. Defaults to pack. Use pack for Resource Pack tools, code for C# inspection or modder for TerrariaModder.",
          },
        ),
      ),
    }),
    async execute(_id, p, signal, _update, ctx) {
      const result = await runtime(
        ctx.cwd,
        p.target ?? "pack",
        false,
        false,
        signal,
      );
      return {
        content: [{ type: "text" as const, text: result.text }],
        details: result,
      };
    },
  });
}
