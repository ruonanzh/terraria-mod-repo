import { join, basename, dirname, resolve, isAbsolute } from "node:path";
import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  constants,
  realpathSync,
  rmdirSync,
  type Stats,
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
// Ownership checks and transaction exclusion adapted from AOTA 4d2fb22.
interface InstallRecord {
  name: string;
  installedDir: string;
  hash: string;
  project: string;
  kind: "pack" | "tml";
}

// Older Windows receipts used the caller's spelling, including short names.
// Accept it only while the plain sibling still resolves to this exact project.
function recordedProject(mod: string, name: string) {
  if (name === basename(mod)) return true;
  if (process.platform !== "win32" || /[. ]$/.test(name)) return false;
  const path = child(dirname(mod), name);
  return requirePlain(path)?.isDirectory() && realpathSync.native(path) === mod;
}

function readRecord(path: string): InstallRecord | null {
  const stat = requirePlain(path);
  if (!stat) return null;
  if (!stat.isFile()) throw Error(`Expected a regular file at ${path}.`);
  try {
    const record = JSON.parse(
      readFileSync(path, "utf8"),
    ) as Partial<InstallRecord>;
    if (
      typeof record.name === "string" &&
      typeof record.installedDir === "string" &&
      typeof record.project === "string" &&
      (record.kind === "pack" || record.kind === "tml") &&
      typeof record.hash === "string" &&
      /^[a-f0-9]{64}$/.test(record.hash)
    )
      return record as InstallRecord;
  } catch {
    // Preserve the file when it does not contain a readable ownership record.
  }
  throw Error(`Could not read the mod install record at ${path}.`);
}

export class InternalNameConflict extends Error {}

export class InstallFailure extends Error {
  constructor(
    reason: InstallFailure["reason"],
    message: string,
    cause?: unknown,
  ) {
    super(message, { cause });
    this.reason = reason;
  }
  readonly reason: "NO_TARGET" | "INVALID_ARTIFACTS";
}

const installsInProgress = new Set<string>();
export async function install(
  mod: string,
  action: "install" | "uninstall",
  options: { save?: string; beforeReceipt?: () => void } = {},
) {
  mod = project(dirname(dirname(mod)), mod);
  const key = mod.toLowerCase();
  if (installsInProgress.has(key))
    throw Error("An operation for this project is in progress.");
  installsInProgress.add(key);
  try {
    return await transact(mod, action, options);
  } finally {
    installsInProgress.delete(key);
  }
}
async function transact(
  mod: string,
  action: "install" | "uninstall",
  options: { save?: string; beforeReceipt?: () => void } = {},
) {
  const cwd = dirname(dirname(mod));
  const paths = readPaths(cwd),
    receipt = join(mod, ".pi-mod.json");
  const source = requirePlain(mod)!;
  const prior = readRecord(receipt);
  if (!paths.gameAssembly && !paths.tmlAssembly)
    throw new InstallFailure(
      "NO_TARGET",
      "The recorded game directory is missing or invalid.",
    );
  const next =
    action === "install"
      ? await verified(mod).catch((e) => {
          throw new InstallFailure("INVALID_ARTIFACTS", String(e), e);
        })
      : undefined;
  if (!next && !prior) throw Error("No installation receipt");
  const kind = next?.kind ?? prior!.kind;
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
    throw new InstallFailure("NO_TARGET", "Recheck install root");
  const assembly = pack ? paths.gameAssembly : paths.tmlAssembly;
  if (!assembly || !requirePlain(assembly)?.isFile())
    throw new InstallFailure("NO_TARGET", "Recheck game paths");
  requirePlain(save);
  if (!pack) requirePlain(dirname(root));
  requirePlain(root);
  const digest = pack ? treeHash : sha;
  let old: string | undefined;
  if (prior) {
    if (
      !recordedProject(mod, prior.project) ||
      (pack && prior.name !== prior.project) ||
      prior.installedDir !== (pack ? prior.project : prior.name + ".tmod")
    )
      throw Error("Receipt mismatch");
    old = child(root, prior.installedDir);
    if (
      digest(old) !== prior.hash ||
      (!pack && readTmod(old).name !== prior.name)
    )
      throw Error("Installed copy changed");
  }
  const projectName = prior?.project ?? basename(mod);
  const target = next
    ? child(root, pack ? projectName : next.name + ".tmod")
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
        throw new InternalNameConflict("Internal name taken: " + f);
    }
  }
  mkdirSync(root, { recursive: true });
  const id = randomUUID(),
    stage = join(root, ".stage-" + id),
    backup = join(root, ".previous-" + id),
    tmp = receipt + "." + id;
  // Only track exclusive creations. Never recursively delete an occupied staging path.
  const owned = new Map<string, Stats>();
  function remember(path: string) {
    const stat = requirePlain(path);
    if (!stat) throw Error("Installed copy changed");
    owned.set(path, stat);
  }
  function matches(path: string, currentPath = path): boolean {
    if (path !== stage && path !== tmp && !matches(dirname(path))) return false;
    const original = owned.get(path);
    const current = requirePlain(currentPath);
    return (
      !!original &&
      !!current &&
      original.ino === current.ino &&
      original.dev === current.dev &&
      (original.isDirectory() ||
        (original.size === current.size &&
          original.mtimeMs === current.mtimeMs))
    );
  }
  function makeStageDirectory(path: string) {
    if (owned.has(path)) {
      if (!matches(path)) throw Error("Installed copy changed");
      return;
    }
    if (path !== stage) makeStageDirectory(dirname(path));
    mkdirSync(path);
    remember(path);
  }
  let moved = false,
    placed = false;
  try {
    if (target) {
      if (pack) {
        makeStageDirectory(stage);
        for (const f of next.list) {
          const dest = join(stage, f);
          makeStageDirectory(dirname(dest));
          copyFileSync(join(next.root, f), dest, constants.COPYFILE_EXCL);
          remember(dest);
        }
      } else {
        copyFileSync(next.artifact, stage, constants.COPYFILE_EXCL);
        remember(stage);
      }
      if (digest(stage) !== next.artifactHash)
        throw Error("Staged digest mismatch");
      writeFileSync(
        tmp,
        JSON.stringify(
          {
            project: projectName,
            kind,
            name: pack ? projectName : next.name,
            installedDir: basename(target),
            hash: next.artifactHash,
          },
          null,
          2,
        ),
        { flag: "wx" },
      );
      remember(tmp);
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
    const current = requirePlain(mod);
    if (
      !current?.isDirectory() ||
      current.ino !== source.ino ||
      current.dev !== source.dev ||
      JSON.stringify(readRecord(receipt)) !== JSON.stringify(prior)
    )
      throw Error("Receipt mismatch");
    if (moved && digest(backup) !== prior!.hash)
      throw Error("Installed copy changed");
    if (target && !matches(tmp)) throw Error("Receipt mismatch");
    if (target) renameSync(tmp, receipt);
    else rmSync(receipt);
  } catch (e) {
    // AOTA 4d2fb22: never overwrite a newly occupied path during rollback.
    try {
      if (placed && target && requirePlain(target)) {
        if (
          requirePlain(stage) ||
          !matches(stage, target) ||
          digest(target) !== next.artifactHash
        )
          throw Error("Installed copy changed");
        renameSync(target, stage);
      }
      if (old && moved) {
        if (requirePlain(old)) throw Error("Install target occupied: " + old);
        renameSync(backup, old);
      }
    } catch {
      const recovery = moved
        ? "Inspect the preserved copy at " +
          backup +
          " and restore it to " +
          old +
          " without overwriting other files."
        : "Inspect the changed installation at " + target + " before retrying.";
      return {
        ok: false,
        reason: "RESTORE_FAILED",
        text: "FAIL: Could not roll back the installation.\nNEXT: " + recovery,
      };
    } finally {
      // A secondary cleanup error must not hide the recovery path.
      for (const [path, original] of [...owned].reverse()) {
        try {
          if (!matches(path)) continue;
          if (original.isDirectory()) rmdirSync(path);
          else rmSync(path);
        } catch {
          // Keep the original transaction error.
        }
      }
    }
    throw e;
  }
  if (moved) {
    try {
      rmSync(backup, { recursive: true, force: true });
    } catch {
      return {
        ok: false,
        installed: Boolean(target),
        reason: target ? "INSTALL_CLEANUP" : "UNINSTALL_CLEANUP",
        text:
          "PARTIAL: " +
          (target ? "Installed " + target : "Removed " + old) +
          ". Could not delete the backup at " +
          backup +
          ".\nNEXT: Check write access to the directory that contains the backup. Confirm that the reported path identifies the backup before cleanup.",
      };
    }
  }
  return {
    ok: true,
    text:
      "PASS: " +
      (target ? "Installed " + target : "Removed " + old) +
      ". The tool did not change which mods or resource packs the player enabled.",
  };
}
