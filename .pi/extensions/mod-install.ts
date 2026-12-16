import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { project, toolFailure } from "../lib/mod-artifacts.ts";
import {
  install,
  InstallFailure,
  InternalNameConflict,
} from "../lib/mod-installation.ts";
// Adapted from AOTA 4d2fb22.
function failure(reason: string, detail: string, next: string) {
  const text = `FAIL: ${detail}\nNEXT: ${next}`;
  return {
    content: [{ type: "text" as const, text }],
    details: { ok: false, reason, detail, text },
  };
}

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_mod",
    label: "install mod",
    description:
      "Use action=install to install the validated artifact. Use action=uninstall to remove the installed copy only if it matches the installation receipt. This tool does not enable mods.",
    promptSnippet:
      "Install a validated project or remove its recorded game copy",
    promptGuidelines: [
      "Use install_mod with action=install only when the player explicitly requests installation or an update to the game copy. First ensure validate_mod passed for this version.",
      "Design approval alone does not authorize install_mod. Keep the validated project in the workspace unless the player requested installation.",
      "Use install_mod with action=uninstall when the player requests removal.",
    ],
    parameters: Type.Object({
      modDir: Type.String({
        description:
          "Player mod directory under your_mods/. Relative paths start at the workspace root.",
      }),
      action: Type.Optional(
        Type.Union([Type.Literal("install"), Type.Literal("uninstall")]),
      ),
    }),
    async execute(_id, p, signal, _update, ctx) {
      const mod = project(ctx.cwd, p.modDir);
      const action = p.action ?? "install";
      if (action !== "install" && action !== "uninstall")
        throw new Error("INVALID_ACTION: Choose install or uninstall.");
      try {
        const result = await install(mod, action);
        return {
          content: [{ type: "text" as const, text: result.text }],
          details: result,
        };
      } catch (e) {
        toolFailure(e);
        if (e instanceof InstallFailure)
          return failure(
            e.reason,
            e.message,
            e.reason === "NO_TARGET"
              ? "Run try_set_game_dir or set_game_dir."
              : "Run validate_mod and fix the reported problems.",
          );
        return failure(
          "INSTALL_CONFLICT",
          String(e),
          e instanceof InternalNameConflict
            ? "Compare the installed mod and the project to check whether they are the same mod. For a new mod, follow these steps. 1. Choose a unique internal name. 2. Run validate_mod to rebuild the mod. 3. Retry installation only if validation passes. Renaming the .tmod file does not change its internal name."
            : "Check the installation receipt and the installed copy before retrying.",
        );
      }
    },
  });
}
