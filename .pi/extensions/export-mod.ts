import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { project, toolFailure } from "../lib/mod-artifacts.ts";
import { exportMod } from "../lib/mod-export.ts";
import { truncate } from "../lib/tool-output.ts";

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "export_mod",
    label: "export mod",
    description:
      "Create a new ZIP in the validated project's dist/ directory. Return its path, SHA-256 and file list. Does not install or upload files.",
    promptSnippet:
      "Export a validated Resource Pack or TerrariaModder project as a local ZIP",
    promptGuidelines: [
      "Use export_mod when the player requests a local share package after validate_mod passes.",
      "Check the export_mod file list before sharing. Ask separately before sending or uploading the ZIP.",
    ],
    parameters: Type.Object({
      modDir: Type.String({
        description:
          "Project directory under your_mods/. Relative paths start at the workspace root.",
      }),
    }),
    async execute(_id, p, signal, _update, ctx) {
      const mod = project(ctx.cwd, p.modDir);
      try {
        const result = await exportMod(mod, signal);
        return {
          content: [
            {
              type: "text" as const,
              text: truncate("PASS: " + JSON.stringify(result)),
            },
          ],
          details: { ok: true, ...result },
        };
      } catch (e) {
        signal?.throwIfAborted();
        toolFailure(e);
        if (e instanceof Error && e.message.startsWith("ZIP_TOOL:")) throw e;
        const text =
          "FAIL: " +
          truncate(String(e), 10, 2000) +
          "\nNEXT: Check the project and dist/ directory. Run validate_mod again before export.";
        return {
          content: [{ type: "text" as const, text }],
          details: { ok: false, text },
        };
      }
    },
  });
}
