import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { join } from "node:path";
import { worldPaths } from "../../tools/world/paths.ts";
import { worldEditorLink } from "../../tools/world/delivery.ts";
import { findBoundMod, portablePath } from "./art-tool-files.ts";
import { markdownPath } from "./asset-worker.ts";
import { saveRoot } from "./game-paths.ts";
import { requirePlain, toolFailure } from "./mod-artifacts.ts";
import { withModderPlayer } from "./player.ts";
import { runWorldProcess } from "./world-process.ts";

type Inspection = {
  name: string;
  width: number;
  height: number;
  spawn: { x: number; y: number };
  total: number;
  warnings: Array<{ kind: "Chest" | "TileEntity"; tile: string; x: number; y: number }>;
};

function summary(r: Inspection) {
  const lines = r.warnings.map(({ kind, tile, x, y }) => {
    const impact = kind === "Chest" ? "Storage may be unavailable." : "The furniture may not work.";
    return `WARN: Missing ${kind} record for ${tile} at (${x}, ${y}). ${impact}`;
  });
  if (r.total > lines.length) lines.push(`NOTE: ${r.total - lines.length} more furniture warnings.`);
  return lines;
}

function result(ok: boolean, text: string, extra: object = {}) {
  return { content: [{ type: "text" as const, text }], details: { ok, text, ...extra } };
}

export function needsWorld(mod: string) {
  if (
    requirePlain(join(mod, "pack")) ||
    requirePlain(join(mod, "modder")) ||
    !requirePlain(join(mod, "worlds"))
  )
    return;
  return result(
    false,
    "FAIL: No world selected.\nNEXT: Supply the selected project.world.json in world.",
  );
}

export async function worldTool(
  ctx: ExtensionContext,
  mod: string,
  world: string,
  action: "validate" | "install" | "uninstall",
  signal?: AbortSignal,
  target: "vanilla" | "modder" = "vanilla",
) {
  const { workspace, root, file, world: dir } = worldPaths(world, ctx.cwd);
  if (root !== mod) throw Error("WRONG_MOD");
  if (action !== "validate") findBoundMod(ctx, workspace, { modDir: portablePath(workspace, mod) });
  signal?.throwIfAborted();
  if (action === "uninstall")
    return result(
      false,
      "FAIL: Installed worlds are player saves.\nNEXT: Ask the player to delete the world in the game.",
    );

  const execute = async (save?: string) => {
    let checked: Inspection & { path?: string; installError?: string };
    try {
      const request = save === undefined
        ? { action: "validate" as const, args: file }
        : { action: "install" as const, args: file, save };
      checked = JSON.parse(await runWorldProcess(workspace, request, signal));
    } catch (e) {
      signal?.throwIfAborted();
      toolFailure(e);
      return result(
        false,
        `FAIL: Invalid world file. ${e instanceof Error ? e.message : e}\nNEXT: Correct the reported problem and run validate_mod again.`,
      );
    }
    if (checked.installError) throw Error(checked.installError);
    if (save === undefined) {
      const path = markdownPath(portablePath(workspace, join(dir, "working/world.wld")));
      return result(
        true,
        [
          "PASS: World file validated.",
          `World: ${checked.name}`,
          `Size: ${checked.width} x ${checked.height} tiles`,
          `Spawn: (${checked.spawn.x}, ${checked.spawn.y})`,
          `[World file](${path})`,
          worldEditorLink(workspace, file),
          ...summary(checked),
        ].join("\n"),
        { ...checked, world },
      );
    }
    const client = target === "modder" ? "TerrariaModder" : "Terraria";
    return result(
      true,
      [
        "PASS: World installed.",
        `Client: ${client}`,
        `World: ${checked.name}`,
        `File: ${checked.path}`,
        "NOTE: Select this world in Single Player.",
        ...summary(checked),
      ].join("\n"),
      { ...checked, world, client },
    );
  };

  if (action === "validate") return execute();
  try {
    return target === "modder" ? await withModderPlayer(execute) : await execute(saveRoot());
  } catch (e) {
    signal?.throwIfAborted();
    toolFailure(e);
    return result(
      false,
      `FAIL: ${e instanceof Error ? e.message : e}\nNEXT: Check the selected world and the destination directory.`,
    );
  }
}
