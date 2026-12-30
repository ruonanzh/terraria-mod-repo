import { randomUUID } from "node:crypto";
import {
  constants,
  linkSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { copyFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { worldPaths } from "../../tools/world/paths.ts";
import { project, requirePlain, sha } from "./mod-artifacts.ts";
import { modInstallDir } from "./modder-runtime.ts";
import { withPlayerClosed } from "./player.ts";

function conflict(): never {
  throw Error("WORLD_INSTALL_CONFLICT");
}

// Compare the receipt only with the deployed file that we are about to replace
// or remove. The working world can change freely between installations.
function ownsTemplate(path: string, receipt: string, name: string, id: string) {
  const installed = requirePlain(path);
  const recorded = requirePlain(receipt);
  if (recorded) {
    if (!recorded.isFile()) conflict();
    let prior;
    try {
      prior = JSON.parse(readFileSync(receipt, "utf8"));
    } catch (error) {
      if (error instanceof SyntaxError) conflict();
      throw error;
    }
    if (
      prior?.project !== name ||
      prior.id !== id ||
      (installed && (!installed.isFile() || prior.hash !== sha(path)))
    )
      conflict();
  } else if (installed) conflict();
  return Boolean(installed);
}

export async function installWorld(
  cwd: string,
  mod: string,
  manifest: string,
  action: "install" | "uninstall",
  validatedHash?: string,
) {
  const { root, world } = worldPaths(manifest, cwd);
  if (root !== project(cwd, mod)) throw Error("WRONG_MOD");
  const library = dirname(modInstallDir(cwd));
  const packs = join(library, "WorldPacks");
  const name = basename(root),
    id = basename(realpathSync.native(world));
  const directory = join(packs, name);
  const path = join(directory, id + ".wld");
  const receipt = join(world, ".world-install.json");

  return withPlayerClosed(dirname(library), async () => {
    for (const dir of [library, packs, directory]) requirePlain(dir);
    const nonce = randomUUID();
    const previous = path + ".old-" + nonce;
    const stage = path + ".new-" + nonce;
    const next = receipt + "." + nonce;
    const installing = action === "install";
    let staged = false,
      prepared = false;
    try {
      if (installing) {
        const working = join(world, "working"),
          source = join(working, "world.wld");
        if (!requirePlain(working)?.isDirectory() || !requirePlain(source)?.isFile())
          throw Error("WORLD_MISSING");
        mkdirSync(directory, { recursive: true });
        await copyFile(source, stage, constants.COPYFILE_EXCL);
        staged = true;
        // Check the exact bytes validated by this call, not a prior version.
        const hash = sha(stage);
        if (validatedHash !== undefined && hash !== validatedHash) throw Error("WORLD_CHANGED");
        writeFileSync(next, JSON.stringify({ project: name, id, hash }), { flag: "wx" });
        prepared = true;
      }

      const owned = ownsTemplate(path, receipt, name, id);
      if (!installing && !owned) conflict();
      if (owned) renameSync(path, previous);
      let placed = false;
      try {
        if (installing) {
          // Publish exclusively. A new occupant is never replaced.
          linkSync(stage, path);
          placed = true;
          renameSync(next, receipt);
          prepared = false;
        } else unlinkSync(receipt);
      } catch (error) {
        if (placed) unlinkSync(path);
        if (owned) {
          linkSync(previous, path);
          unlinkSync(previous);
        }
        throw error;
      }
      if (owned) unlinkSync(previous);
    } finally {
      if (staged) unlinkSync(stage);
      if (prepared) unlinkSync(next);
    }
    return { path };
  });
}
