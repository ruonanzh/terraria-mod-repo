import { realpathSync } from "node:fs";
import { basename, dirname, relative, resolve } from "node:path";
import { project, requirePlain } from "../../.pi/lib/mod-artifacts.ts";

export function worldPaths(manifestPath: string, workspaceRoot?: string) {
  const file = resolve(workspaceRoot ?? process.cwd(), manifestPath);
  const world = dirname(file);
  const parent = dirname(world);
  if (basename(file) !== "project.world.json" || basename(parent) !== "worlds")
    throw Error("PROJECT: Expected a world project manifest path under your_mods/<project>/worlds/<id>");
  const root = dirname(parent);
  const workspace = dirname(dirname(root));
  // macOS can report the same workspace through /var and /private/var.
  if (
    workspaceRoot &&
    relative(workspaceRoot, workspace) &&
    relative(realpathSync.native(workspaceRoot), realpathSync.native(workspace))
  )
    throw Error("PROJECT: Expected a world in the current workspace");
  const projectRoot = project(workspace, root);
  if (!requirePlain(parent)?.isDirectory() || !requirePlain(world)?.isDirectory() || !requirePlain(file)?.isFile())
    throw Error("PROJECT: Missing world manifest");
  const directory = resolve(projectRoot, "worlds", basename(world));
  return {
    file: resolve(directory, "project.world.json"),
    world: directory,
    root: projectRoot,
    workspace: dirname(dirname(projectRoot)),
  };
}
