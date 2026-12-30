import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { worldPaths } from "../../tools/world/paths.ts";
import { worldEditorLink } from "../../tools/world/delivery.ts";
import { findBoundMod, portablePath } from "./art-tool-files.ts";
import { markdownPath } from "./asset-worker.ts";
import { readPaths } from "./game-paths.ts";
import { requirePlain, toolFailure } from "./mod-artifacts.ts";
import { playerRuntime } from "./player.ts";
import { installWorld } from "./world-installation.ts";
import { runWorldProcess } from "./world-process.ts";

type Inspection = {
  name: string;
  width: number;
  height: number;
  spawn: { x: number; y: number };
  hash: string;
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

// Installation needs the deployed player's preset menu. It does not need
// the compiler, the source cache or a particular project build.
async function checkPlayer(cwd: string) {
  const { gameDir } = readPaths(cwd);
  if (process.platform !== "darwin" || !gameDir) throw Error("MODDER_PLATFORM");
  const runtime = join(homedir(), ".gamer-agent-pi/terraria-modder/runtime/mac");
  const record = join(runtime, "ready.json");
  if (!requirePlain(record)?.isFile()) throw Error("PLAYER_APP_MISSING");
  const { commit } = JSON.parse(readFileSync(record, "utf8"));
  await playerRuntime({ commit, app: join(gameDir, "Terraria.app"), sourceDir: "" }, false);
  if (!readFileSync(join(runtime, "run-mac.sh"), "utf8").includes("TERRARIAMODDER_WORLDPACKS="))
    throw Error("WORLD_PRESETS_UNAVAILABLE");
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
) {
  const { workspace, root, file, world: dir } = worldPaths(world, ctx.cwd);
  if (root !== mod) throw Error("WRONG_MOD");
  if (action !== "validate") findBoundMod(ctx, workspace, { modDir: portablePath(workspace, mod) });
  signal?.throwIfAborted();
  let checked: Inspection | undefined;
  if (action !== "uninstall") {
    try {
      checked = JSON.parse(
        await runWorldProcess(workspace, { action: "validate", args: file }, signal),
      ) as Inspection;
    } catch (e) {
      signal?.throwIfAborted();
      toolFailure(e);
      return result(
        false,
        `FAIL: Invalid world file. ${e instanceof Error ? e.message : e}\nNEXT: Correct the reported problem and run validate_mod again.`,
      );
    }
    if (action === "validate") {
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
    try {
      await checkPlayer(workspace);
    } catch (e) {
      toolFailure(e);
      return result(
        false,
        `FAIL: TerrariaModder is unavailable. ${e instanceof Error ? e.message : e}\nNEXT: Run check_runtime with target=modder on a supported Mac.`,
      );
    }
  }
  signal?.throwIfAborted();
  try {
    const { path } = await installWorld(workspace, mod, file, action, checked?.hash);
    const lines = checked
      ? [
          "PASS: World preset installed.",
          `World: ${checked.name}`,
          `File: ${path}`,
          "NOTE: Open TerrariaModder. Select Single Player and choose a character. Open World Presets, select Create World and confirm the name.",
          ...summary(checked),
        ]
      : ["PASS: World preset removed.", `File: ${path}`, "NOTE: Existing player worlds are unchanged."];
    return result(true, lines.join("\n"), { world, path, warnings: checked?.warnings ?? [] });
  } catch (e) {
    toolFailure(e);
    return result(
      false,
      `FAIL: ${e instanceof Error ? e.message : e}\nNEXT: Check the selected preset and its installation receipt. Close TerrariaModder before retrying.`,
    );
  }
}
