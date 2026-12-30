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
import { requirePlain, treeHash, verified, project } from "./mod-artifacts.ts";
import { modInstallDir } from "./modder-runtime.ts";
import { withPlayerClosed } from "./player.ts";
import { manifest } from "./modder-build.ts";

function libraryRoot(cwd: string) {
  const root = modInstallDir(cwd);
  for (let p = root; p !== dirname(p); p = dirname(p)) requirePlain(p);
  return root;
}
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
  kind: "pack" | "tml" | "modder";
  commit?: string;
  platform?: string;
  build?: string;
  inputHash?: string;
  loaderHash?: string;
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
      (record.kind === "pack" ||
        record.kind === "tml" ||
        record.kind === "modder") &&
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
  readonly reason: "NO_TARGET" | "INVALID_ARTIFACTS" | "MODDER_PLATFORM";
}

type InstallOptions = {
  packTarget?: "vanilla" | "modder";
  save?: string;
  beforeReceipt?: () => void;
};

const installsInProgress = new Set<string>();
export async function install(
  mod: string,
  action: "install" | "uninstall",
  options: InstallOptions = {},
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
  options: InstallOptions,
) {
  const cwd = dirname(dirname(mod));
  const modderPack = options.packTarget === "modder";
  if (modderPack && process.platform !== "darwin")
    throw new InstallFailure(
      "MODDER_PLATFORM",
      "MODDER_PLATFORM: Requires macOS and Terraria.app with FNA.",
    );
  const paths = readPaths(cwd),
    receipt = join(mod, modderPack ? ".pi-modder-pack.json" : ".pi-mod.json");
  const source = requirePlain(mod)!;
  const prior = readRecord(receipt);
  if (!paths.gameAssembly)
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
  if (!["pack", "modder"].includes(kind) || (prior && prior.kind !== kind))
    throw Error("Package type changed");
  const pack = kind === "pack";
  if (options.packTarget !== undefined && !pack)
    throw Error("WRONG_ARTIFACT: " + kind);
  const save = modderPack
    ? join(dirname(dirname(modInstallDir(cwd))), "player")
    : (options.save ?? saveRoot());
  const root = !pack
    ? libraryRoot(cwd)
    : modderPack
      ? join(save, "ResourcePacks")
      : paths.packRoot;

  if (
    !root ||
    !isAbsolute(root) ||
    (pack && root !== join(save, "ResourcePacks"))
  )
    throw new InstallFailure("NO_TARGET", "Recheck install root");
  const assembly = paths.gameAssembly;
  if (!assembly || !requirePlain(assembly)?.isFile())
    throw new InstallFailure("NO_TARGET", "Recheck game paths");
  if (pack) requirePlain(save);

  const apply = async () => {
    // withPlayerClosed accepts a new or empty profile. Initialize it just as
    // run-mac.sh does before adding the first file to the player directory.
    if (modderPack && next && !requirePlain(join(save, ".mintlab/version"))) {
      mkdirSync(join(save, ".mintlab"), { recursive: true, mode: 0o700 });
      writeFileSync(join(save, ".mintlab/version"), "1\n", { flag: "wx" });
    }
    return replacePackage(
      root,
      mod,
      receipt,
      source,
      prior,
      next,
      !pack ? undefined : modderPack ? "TerrariaModder" : "Terraria",
      options.beforeReceipt,
    );
  };
  return pack && !modderPack
    ? apply()
    : withPlayerClosed(dirname(dirname(root)), apply);
}
function replacePackage(
  root: string,
  mod: string,
  receipt: string,
  source: Stats,
  prior: InstallRecord | null,
  next: Awaited<ReturnType<typeof verified>> | undefined,
  client: "Terraria" | "TerrariaModder" | undefined,
  beforeReceipt?: () => void,
) {
  const kind = next?.kind ?? prior!.kind;
  const pack = kind === "pack";
  requirePlain(root);
  const digest = treeHash;
  let old: string | undefined;
  if (prior) {
    if (
      !recordedProject(mod, prior.project) ||
      (pack && prior.name !== prior.project) ||
      prior.installedDir !== prior.project
    )
      throw Error("Receipt mismatch");
    old = child(root, prior.installedDir);
    if (
      digest(old) !== prior.hash ||
      (!pack && manifest(old).name !== prior.name)
    )
      throw Error("Installed copy changed");
  }
  const projectName = prior?.project ?? basename(mod);
  const target = next ? child(root, projectName) : undefined;
  if (target && target !== old && requirePlain(target))
    throw Error("Install target occupied: " + target);
  if (target && !pack && requirePlain(root)) {
    for (const f of readdirSync(root)) {
      const other = child(root, f);
      if (
        other !== old &&
        requirePlain(other)?.isDirectory() &&
        requirePlain(join(other, "manifest.json"))?.isFile() &&
        manifest(other).name === next.name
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
  const prefs = join(
    dirname(dirname(root)),
    "player/.mintlab/enabled-mods.client.json",
  );
  const prefTmp = prefs + "." + id;
  let original: string | undefined;
  function setSelection(text: string) {
    writeFileSync(prefTmp, text, { flag: "wx" });
    try {
      renameSync(prefTmp, prefs);
    } finally {
      rmSync(prefTmp, { force: true });
    }
  }
  let moved = false,
    placed = false;
  try {
    if (target) {
      makeStageDirectory(stage);
      for (const f of next.list) {
        const dest = join(stage, f);
        makeStageDirectory(dirname(dest));
        copyFileSync(join(next.root, f), dest, constants.COPYFILE_EXCL);
        remember(dest);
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
            ...(!pack && {
              commit: next.commit,
              platform: next.platform,
              build: next.build,
              inputHash: next.inputHash,
              loaderHash: next.loaderHash,
            }),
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
    if (!pack && prior?.name !== next?.name && requirePlain(prefs)?.isFile()) {
      const text = readFileSync(prefs, "utf8");
      let ids: unknown;
      try {
        ids = JSON.parse(text);
      } catch {
        /* Core keeps a malformed list disabled. */
      }
      if (Array.isArray(ids) && ids.every((v) => typeof v === "string")) {
        const keep = ids.filter((v) => v !== prior?.name && v !== next?.name);
        if (keep.length !== ids.length) {
          setSelection(JSON.stringify(keep));
          original = text;
        }
      }
    }
    beforeReceipt?.();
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
      if (original !== undefined) setSelection(original);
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
      (pack
        ? ".\nClient: " +
          client +
          (target
            ? "\nNOTE: Enable the Resource Pack and set its priority in the game."
            : "")
        : target
          ? ". Open ~/Applications/TerrariaModder.app. Press F6 to choose mods. Save, exit and reopen the app to apply changes. New mods start disabled."
          : ". Removed this mod from the next launch. Player saves and mod data remain."),
  };
}

export async function verifiedInstallation(mod: string) {
  const current = await verified(mod);
  const receipt = readRecord(join(current.mod, ".pi-mod.json"));
  if (
    !receipt ||
    receipt.kind !== "modder" ||
    current.kind !== "modder" ||
    !recordedProject(current.mod, receipt.project) ||
    receipt.project !== receipt.installedDir ||
    receipt.name !== current.name ||
    receipt.hash !== current.artifactHash ||
    receipt.commit !== current.commit ||
    receipt.platform !== current.platform ||
    receipt.build !== current.build ||
    receipt.inputHash !== current.inputHash ||
    receipt.loaderHash !== current.loaderHash
  )
    throw Error("Receipt mismatch");
  const library = libraryRoot(dirname(dirname(current.mod)));
  const root = child(library, receipt.installedDir);
  if (treeHash(root) !== receipt.hash) throw Error("Installed copy changed");
  return { ...current, root, artifact: root };
}
