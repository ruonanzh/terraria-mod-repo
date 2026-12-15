import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { project, toolFailure } from "../lib/mod-artifacts.ts";
import { install } from "../lib/mod-installation.ts";
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_mod",
    label: "install mod",
    description:
      "Install the last validated artifact or uninstall its unchanged copy by receipt. Does not enable mods.",
    parameters: Type.Object({
      modDir: Type.String(),
      action: Type.Optional(
        Type.Union([Type.Literal("install"), Type.Literal("uninstall")]),
      ),
    }),
    async execute(_id, p, signal, _update, ctx) {
      const mod = project(ctx.cwd, p.modDir);
      const result = await install(mod, p.action ?? "install").catch((e) => {
        toolFailure(e);
        return {
          ok: false,
          text:
            "FAIL: " +
            String(e) +
            "\nNEXT: Check paths, receipt and validation before retrying.",
        };
      });
      return {
        content: [{ type: "text" as const, text: result.text }],
        details: result,
      };
    },
  });
}
