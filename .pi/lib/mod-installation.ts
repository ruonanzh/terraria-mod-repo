import { join, basename, dirname, resolve, isAbsolute } from "node:path";
import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  rmSync,
  copyFileSync,
  readdirSync,
} from "node:fs";
import { readPaths, saveRoot } from "./game-paths.ts";
import {
  requirePlain,
  sha,
  treeHash,
  verified,
  project,
} from "./mod-artifacts.ts";
import { readTmod } from "./tml-build.ts";

function child(root: string, name: string) {
  if (
    !name ||
    basename(name) !== name ||
    /[\\/:]/.test(name) ||
    dirname(resolve(root, name)) !== root
  )
    throw Error("Invalid install identity");
  return join(root, name);
}
export async function install(
  mod: string,
  action: "install" | "uninstall",
  options: { save?: string; beforeReceipt?: () => void } = {},
) {
  const cwd = dirname(dirname(mod));
  project(cwd, mod);
  const paths = readPaths(cwd),
    receipt = join(mod, ".pi-mod.json");
  const prior = requirePlain(receipt)
    ? JSON.parse(readFileSync(receipt, "utf8"))
    : undefined;
  const next = action === "install" ? await verified(mod) : undefined;
  if (!next && !prior) throw Error("No installation receipt");
  const kind = next?.kind ?? prior.kind;
  if (!["pack", "tml"].includes(kind) || (prior && prior.kind !== kind))
    throw Error("Package type changed");
  const pack = kind === "pack",
    save = options.save ?? saveRoot();
  if (!pack && paths.tmlBranch && paths.tmlBranch !== "stable")
    throw Error(
      "Unverified installation root for tModLoader " + paths.tmlBranch,
    );
  const root = pack ? paths.packRoot : paths.tmlRoot;
  const expected = pack
    ? join(save, "ResourcePacks")
    : join(save, "tModLoader", "Mods");
  if (!root || !isAbsolute(root) || root !== expected)
    throw Error("Recheck install root");
  const assembly = pack ? paths.gameAssembly : paths.tmlAssembly;
  if (!assembly || !requirePlain(assembly)?.isFile())
    throw Error("Recheck game paths");
  requirePlain(save);
  if (!pack) requirePlain(dirname(root));
  requirePlain(root);
  const digest = pack ? treeHash : sha;
  let old: string | undefined;
  if (prior) {
    if (
      prior.project !== basename(mod) ||
      typeof prior.name !== "string" ||
      prior.installedDir !== (pack ? basename(mod) : prior.name + ".tmod")
    )
      throw Error("Receipt mismatch");
    old = child(root, prior.installedDir);
    if (
      digest(old) !== prior.hash ||
      (!pack && readTmod(old).name !== prior.name)
    )
      throw Error("Installed copy changed");
  }
  const target = next
    ? child(root, pack ? basename(mod) : next.name + ".tmod")
    : undefined;
  if (target && target !== old && requirePlain(target))
    throw Error("Install target occupied: " + target);
  if (target && !pack && requirePlain(root)) {
    for (const f of readdirSync(root).filter((f) => /\.tmod$/i.test(f))) {
      const other = child(root, f);
      if (
        other !== old &&
        requirePlain(other)?.isFile() &&
        readTmod(other).name === next.name
      )
        throw Error("Internal name taken: " + f);
    }
  }
  mkdirSync(root, { recursive: true });
  const id = randomUUID(),
    stage = join(root, ".stage-" + id),
    backup = join(root, ".previous-" + id),
    tmp = receipt + "." + id;
  let moved = false,
    placed = false;
  try {
    if (target) {
      if (pack) {
        mkdirSync(stage);
        for (const f of next.list) {
          mkdirSync(dirname(join(stage, f)), { recursive: true });
          copyFileSync(join(next.root, f), join(stage, f));
        }
      } else copyFileSync(next.artifact, stage);
      if (digest(stage) !== next.artifactHash)
        throw Error("Staged digest mismatch");
      writeFileSync(
        tmp,
        JSON.stringify(
          {
            project: basename(mod),
            kind,
            name: next.name,
            installedDir: basename(target),
            hash: next.artifactHash,
          },
          null,
          2,
        ),
        { flag: "wx" },
      );
    }
    if (old) {
      renameSync(old, backup);
      moved = true;
    }
    if (target) {
      renameSync(stage, target);
      placed = true;
    }
    options.beforeReceipt?.();
    if (target) renameSync(tmp, receipt);
    else rmSync(receipt);
  } catch (e) {
    if (placed && target) renameSync(target, stage);
    if (old && moved) renameSync(backup, old);
    throw e;
  } finally {
    rmSync(tmp, { force: true });
    rmSync(stage, { recursive: true, force: true });
  }
  if (moved) rmSync(backup, { recursive: true, force: true });
  return {
    ok: true,
    text:
      "PASS: " +
      (target ? "Installed " + target : "Removed " + old) +
      ". Enablement unchanged.",
  };
}
