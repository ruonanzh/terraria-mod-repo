import { needsWorld, worldTool } from "../lib/world-tools.ts";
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
      "Install, update or remove a Resource Pack, a TerrariaModder mod or a world preset. Use packTarget to select the client for a Resource Pack. The player controls pack activation and priority in the game. Supply world for one preset. Players create saves in TerrariaModder. Existing saves stay unchanged.",
    promptSnippet: "Install, update or remove a package or a world preset",
    promptGuidelines: [
      "Use install_mod with action=install only when the player explicitly requests installation or an update to the game copy. First ensure validate_mod passed for this version.",
      "Design approval alone does not authorize install_mod. Keep the validated project in the workspace unless the player requested installation.",
      "Use install_mod with action=uninstall when the player requests removal.",
      "Use install_mod with world for a world preset. Tell the player how to create a world from it.",
    ],
    parameters: Type.Object({
      packTarget: Type.Optional(
        Type.Union([Type.Literal("vanilla"), Type.Literal("modder")], {
          description:
            "Optional. Installation target for a Resource Pack. Use vanilla for Terraria or modder for TerrariaModder on macOS. Defaults to vanilla.",
        }),
      ),
      world: Type.Optional(
        Type.String({
          description:
            "Optional. Path to the selected project.world.json. Relative paths start at the workspace root.",
        }),
      ),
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
      const { packTarget } = p;
      if (
        packTarget !== undefined &&
        (p.world !== undefined ||
          (packTarget !== "vanilla" && packTarget !== "modder"))
      )
        throw Error("INVALID_TARGET: packTarget");
      if (p.world !== undefined)
        return worldTool(ctx, mod, p.world, action, signal);
      const missing = needsWorld(mod);
      if (missing) return missing;
      try {
        const result = await install(mod, action, { packTarget });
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
            e.reason === "MODDER_PLATFORM"
              ? "Run check_runtime with target=modder on a supported Mac."
              : e.reason === "NO_TARGET"
                ? "Run try_set_game_dir or set_game_dir."
                : "Run validate_mod and fix the reported problems.",
          );
        return failure(
          "INSTALL_CONFLICT",
          String(e),
          e instanceof InternalNameConflict
            ? "Check the installed mod ID. For a different mod, choose a unique ID and run validate_mod before retrying installation."
            : "Check the installation receipt and the installed copy before retrying.",
        );
      }
    },
  });
}
