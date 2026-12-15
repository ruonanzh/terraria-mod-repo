import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { project, validate } from "../lib/mod-artifacts.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "validate_mod",
    label: "validate mod",
    description:
      "Validate the bound project. Compile tModLoader sources in isolation and record artifact hashes under obj.",
    parameters: Type.Object({ modDir: Type.String() }),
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
