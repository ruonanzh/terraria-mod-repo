import { join, basename, dirname, isAbsolute } from "node:path";
import {
  constants,
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { readPaths, saveRoot } from "./game-paths.ts";
import {
  files,
  requirePlain,
  treeHash,
  verified,
  project,
} from "./mod-artifacts.ts";
import { modInstallDir } from "./modder-runtime.ts";
import { withModderPlayer, withPlayerClosed } from "./player.ts";

type Package = Awaited<ReturnType<typeof verified>>;
type InstallRecord = {
  project: string;
  kind: "pack" | "modder";
  name: string;
  installedDir: string;
  hash?: string;
  files?: string[];
};

function libraryRoot(cwd: string) {
  const root = modInstallDir(cwd);
  for (let p = root; p !== dirname(p); p = dirname(p)) requirePlain(p);
  return root;
}

// Windows receipts can use an older spelling of the same project directory.
function recordedProject(mod: string, name: string) {
  if (name === basename(mod)) return true;
  if (process.platform !== "win32" || !name || /[\\/:]|[. ]$/.test(name))
    return false;
  const path = join(dirname(mod), name);
  return requirePlain(path)?.isDirectory() && realpathSync.native(path) === mod;
}

function readRecord(
  mod: string,
  receipt: string,
  kind: string,
): InstallRecord | undefined {
  if (!requirePlain(receipt)?.isFile()) return;
  let r: InstallRecord;
  try {
    r = JSON.parse(readFileSync(receipt, "utf8"));
  } catch (error) {
    if (error instanceof SyntaxError) return;
    throw error;
  }
  if (
    r?.kind !== kind ||
    typeof r.project !== "string" ||
    typeof r.installedDir !== "string" ||
    typeof r.name !== "string" ||
    !recordedProject(mod, r.project) ||
    (kind === "pack" && r.name !== r.project)
  )
    return;
  // Never accept arbitrary paths or another project's directory from a record.
  if (
    !r.installedDir.startsWith(r.project) ||
    !/^(?:_pimod(?:[1-9][0-9]*)?)?$/.test(
      r.installedDir.slice(r.project.length),
    )
  )
    return;
  return r;
}

function freeName(root: string, name: string) {
  let candidate = name;
  for (
    let n = 0;
    lstatSync(join(root, candidate), { throwIfNoEntry: false });
    n++
  )
    candidate = name + "_pimod" + (n || "");
  return candidate;
}

export class InternalNameConflict extends Error {}

// Read installed IDs without applying the build rules for a new project.
function installedManifest(dir: string) {
  const path = join(dir, "manifest.json");
  if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) return;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as {
      id?: string;
      entry_dll?: string;
    };
  } catch (e) {
    if (!(e instanceof SyntaxError)) throw e;
  }
}

function checkModId(root: string, installedDir: string, id: string) {
  for (const dir of readdirSync(root, { withFileTypes: true })) {
    if (
      !dir.isDirectory() ||
      dir.name.startsWith(".") ||
      dir.name === installedDir
    )
      continue;
    if (installedManifest(join(root, dir.name))?.id === id)
      throw new InternalNameConflict("Internal name taken: " + dir.name);
  }
}

export class InstallFailure extends Error {
  readonly reason: "NO_TARGET" | "INVALID_ARTIFACTS" | "MODDER_PLATFORM";
  constructor(
    reason: InstallFailure["reason"],
    message: string,
    cause?: unknown,
  ) {
    super(message, { cause });
    this.reason = reason;
  }
}

type InstallOptions = {
  target?: "vanilla" | "modder";
  save?: string;
  beforeReceipt?: () => void;
};

const installsInProgress = new Set<string>();
export async function install(mod: string, options: InstallOptions = {}) {
  mod = project(dirname(dirname(mod)), mod);
  const key = mod.toLowerCase();
  if (installsInProgress.has(key))
    throw Error("An operation for this project is in progress.");
  installsInProgress.add(key);
  try {
    const cwd = dirname(dirname(mod));
    const { target } = options;
    if (target === "modder" && process.platform !== "darwin")
      throw new InstallFailure(
        "MODDER_PLATFORM",
        "MODDER_PLATFORM: Requires macOS and Terraria.app with FNA.",
      );
    const next = await verified(mod).catch((e) => {
      throw new InstallFailure("INVALID_ARTIFACTS", String(e), e);
    });
    const write = (root: string) => replacePackage(mod, root, next, options);
    if (next.kind === "modder") {
      if (target === "vanilla") throw Error("WRONG_ARTIFACT: " + next.kind);
      const root = libraryRoot(cwd);
      return await withPlayerClosed(dirname(dirname(root)), () => write(root));
    }
    if (target === "modder")
      return await withModderPlayer((player) =>
        write(join(player, "ResourcePacks")),
      );
    const save = options.save ?? saveRoot();
    const { packRoot } = readPaths(cwd);
    if (!isAbsolute(save) || packRoot !== join(save, "ResourcePacks"))
      throw new InstallFailure("NO_TARGET", "Recheck install root");
    requirePlain(save);
    return await write(packRoot);
  } finally {
    installsInProgress.delete(key);
  }
}

// Keep the player's F6 selection on updates. New IDs start disabled.
function resetSelection(
  root: string,
  previous: string | undefined,
  id: string,
  temp: string,
) {
  if (previous === id) return;
  const path = join(
    dirname(dirname(root)),
    "player/.mintlab/enabled-mods.client.json",
  );
  if (!requirePlain(path)?.isFile()) return;
  let ids;
  const original = readFileSync(path, "utf8");
  try {
    ids = JSON.parse(original);
  } catch (e) {
    if (e instanceof SyntaxError) return;
    throw e;
  }
  if (!Array.isArray(ids) || !ids.every((v) => typeof v === "string")) return;
  const keep = ids.filter((v) => v !== previous && v !== id);
  if (keep.length === ids.length) return;
  const write = (text: string) => {
    const tmp = join(temp, "selection");
    writeFileSync(tmp, text, { flag: "wx" });
    renameSync(tmp, path);
  };
  write(JSON.stringify(keep));
  return () => write(original);
}

async function replacePackage(
  mod: string,
  root: string,
  next: Package,
  options: InstallOptions,
) {
  const pack = next.kind === "pack",
    modderPack = pack && options.target === "modder";
  const receipt = join(
    mod,
    modderPack ? ".pi-modder-pack.json" : ".pi-mod.json",
  );
  const prior = readRecord(mod, receipt, next.kind);
  const projectName = prior?.project ?? basename(mod);
  requirePlain(root);
  mkdirSync(root, { recursive: true });
  const installedDir = prior?.installedDir ?? freeName(root, projectName);
  const target = join(root, installedDir);
  const old = requirePlain(target);
  if (old && (!prior || !old.isDirectory())) throw Error("Receipt mismatch");
  if (!pack) checkModId(root, installedDir, next.name);

  // Prepare a complete replacement before moving the previous directory.
  const temp = mkdtempSync(join(root, ".stage-"));
  const stage = join(temp, "new"),
    backup = join(temp, "old");
  const tmp = receipt + "." + basename(temp);
  const record: InstallRecord = {
    project: projectName,
    kind: next.kind,
    name: pack ? projectName : next.name,
    installedDir,
    hash: pack ? undefined : next.artifactHash,
    files: next.list,
  };
  let moved = false,
    placed = false,
    prepared = false;
  let restoreSelection: (() => void) | undefined;
  try {
    const copy = (source: string, file: string) => {
      const dest = join(stage, file);
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(join(source, file), dest, constants.COPYFILE_EXCL);
    };
    for (const file of next.list) copy(next.root, file);
    if (old) {
      // Preserve files outside the package (for example workshop.json).
      const managed = new Set<string>(next.list);
      if (Array.isArray(prior?.files)) {
        for (const file of prior.files) managed.add(file);
      } else if (!pack) {
        // Legacy records have no file list. A second DLL would prevent loading.
        const entry = installedManifest(target)?.entry_dll;
        if (entry && /\.dll$/i.test(entry)) managed.add(entry);
      }
      for (const file of files(target))
        if (!managed.has(file)) copy(target, file);
    }
    writeFileSync(tmp, JSON.stringify(record, null, 2), { flag: "wx" });
    prepared = true;
    if (old) {
      renameSync(target, backup);
      moved = true;
    }
    renameSync(stage, target);
    placed = true;
    if (!pack)
      restoreSelection = resetSelection(root, prior?.name, next.name, temp);
    options.beforeReceipt?.();
    renameSync(tmp, receipt);
    prepared = false;
  } catch (e) {
    if (placed) renameSync(target, stage);
    if (moved) renameSync(backup, target);
    restoreSelection?.();
    rmSync(temp, { recursive: true, force: true });
    throw e;
  } finally {
    if (prepared) rmSync(tmp, { force: true });
  }
  try {
    rmSync(temp, { recursive: true, force: true });
  } catch {
    return {
      ok: false,
      installed: true,
      reason: "INSTALL_CLEANUP",
      text:
        "PARTIAL: Installed " +
        target +
        ". Could not delete the backup at " +
        backup +
        ".\nNEXT: Check write access to the directory that contains the backup. Confirm that the reported path identifies the backup before cleanup.",
    };
  }
  return {
    ok: true,
    text:
      "PASS: Installed " +
      target +
      (pack
        ? ".\nClient: " +
          (modderPack ? "TerrariaModder" : "Terraria") +
          "\nNOTE: Enable the Resource Pack and set its priority in the game."
        : ". Open ~/Applications/TerrariaModder.app. Press F6 to choose mods. Save, exit and reopen the app to apply changes. New mods start disabled."),
  };
}

// Only the installed-code test checks that the selected binary matches the build.
export async function verifiedInstallation(mod: string) {
  const current = await verified(mod);
  const receipt = readRecord(
    current.mod,
    join(current.mod, ".pi-mod.json"),
    "modder",
  );
  if (
    !receipt ||
    current.kind !== "modder" ||
    receipt.name !== current.name ||
    receipt.hash !== current.artifactHash
  )
    throw Error("Receipt mismatch");
  const root = join(
    libraryRoot(dirname(dirname(current.mod))),
    receipt.installedDir,
  );
  if (treeHash(root) !== current.artifactHash)
    throw Error("Installed copy changed");
  return { ...current, root, artifact: root };
}
