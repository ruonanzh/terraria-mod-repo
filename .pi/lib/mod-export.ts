const unsafe = "EXPORT_PATH: Unsafe path or linked file.";
const empty = "EXPORT_EMPTY: No supported Resource Pack assets.";
const changed = "EXPORT_CHANGED: Project changed during export.";
const missingBuild = "EXPORT_BUILD: Missing Terraria build number.";
const archiveError =
  "ZIP_TOOL: Cannot create the ZIP with the system archive tool.";

import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  readFileSync,
  constants,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import {
  files,
  requirePlain,
  sha,
  treeHash,
  verified,
} from "./mod-artifacts.ts";
import { shareReadme } from "./share-readme.ts";

const packAsset =
  /^Content\/(?:Images\/.+\.png|Localization\/[^/]+\.(?:json|csv)|Music\/Music_\d+\.(?:ogg|wav|mp3)|(?:Sounds|Images|Fonts|Music)\/.+\.xnb)$/;
function portable(path: string) {
  for (const part of path.split("/")) {
    if (
      !part ||
      /^[.]|[. ]$|[<>:"\\|?*\x00-\x1f]|^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(
        part,
      )
    )
      throw Error(unsafe);
  }
}

export async function exportMod(mod: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const r = await verified(mod);
  const code = r.kind === "modder";
  if (code) portable(r.name);
  if (code && !/^\d+$/.test(r.build)) throw Error(missingBuild);
  const list: string[] = code
    ? r.list
    : r.list.filter(
        (p: string) =>
          p === "pack.json" || p === "icon.png" || packAsset.test(p),
      );
  if (!code && !list.some((p) => packAsset.test(p))) throw Error(empty);
  const dist = join(mod, "dist");
  requirePlain(dist);
  const work = mkdtempSync(join(tmpdir(), "terraria-export-"));
  try {
    const stage = join(work, "stage"),
      root = code ? join(stage, r.name) : stage;
    const seen = new Set<string>();
    for (const path of list) {
      portable(path);
      const key = path.normalize("NFC").toLowerCase();
      const source = join(r.root, path);
      if (seen.has(key) || requirePlain(source)?.nlink !== 1)
        throw Error(unsafe);
      seen.add(key);
      const target = join(root, path);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(source, target, constants.COPYFILE_EXCL);
    }
    if (treeHash(root, list) !== treeHash(r.root, list)) throw Error(changed);
    if (code)
      writeFileSync(join(root, "README.txt"), shareReadme(r), { flag: "wx" });
    const inventory = files(stage).sort();
    const archive = join(work, "package.zip");
    const windows = process.platform === "win32";
    try {
      await promisify(execFile)(
        windows ? "tar.exe" : "/usr/bin/zip",
        [
          ...(windows ? ["-a", "-cf"] : ["-X", "-q", "-r"]),
          archive,
          ...readdirSync(stage),
        ],
        {
          cwd: stage,
          signal,
          windowsHide: true,
          env: { ...process.env, ZIPOPT: "" },
        },
      );
    } catch (e) {
      signal?.throwIfAborted();
      throw Error(archiveError, { cause: e });
    }
    const current = await verified(mod);
    if (
      current.id !== r.id ||
      treeHash(root, list) !== treeHash(current.root, list)
    )
      throw Error(changed);
    signal?.throwIfAborted();
    const sha256 = sha(archive);
    let version = r.version;
    if (!code) {
      const { major, minor } = JSON.parse(
        readFileSync(join(root, "pack.json"), "utf8").replace(/^\uFEFF/, ""),
      ).Version;
      if (!Number.isInteger(major) || !Number.isInteger(minor))
        throw Error(unsafe);
      version = String(major) + "." + minor;
    }
    requirePlain(dist);
    mkdirSync(dist, { recursive: true });
    const zip = join(
      dist,
      (code ? r.name : "resource-pack") +
        "-" +
        version +
        "-" +
        randomUUID() +
        ".zip",
    );
    copyFileSync(archive, zip, constants.COPYFILE_EXCL);
    return { zip, sha256, files: inventory };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
