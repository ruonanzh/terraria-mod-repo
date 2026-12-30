import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runtime } from "../lib/runtime.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_runtime",
    label: "check runtime",
    description:
      "Check Resource Pack tools, TerrariaModder on macOS or C# inspection. Code inspection uses a .NET 10 runtime and the bundled probe. Use validate_mod to check the build.",
    promptSnippet: "Check prerequisites after recording the game directory",
    promptGuidelines: [
      "Use check_runtime with target pack for vanilla, modder for macOS code mods or world preset installation or code for inspection. Check again after setup.",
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
      const result = await runtime(
        ctx.cwd,
        p.target ?? "pack",
        false,
        undefined,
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
