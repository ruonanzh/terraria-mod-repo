import {
  mkdirSync,
  readFileSync,
  openSync,
  readSync,
  closeSync,
  statSync,
  writeFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { dirname, basename, join, relative, resolve, isAbsolute } from "node:path";
import { homedir } from "node:os";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

export interface Paths {
  gameDir?: string;
  gameBuild?: string;
  gameVersion?: string;
  tmlVersion?: string;
  tmlBranch?: string;
  gameAssembly?: string;
  workshopDir?: string;
  tmlDir?: string;
  tmlBuild?: string;
  tmlAssembly?: string;
  tmlWorkshopDir?: string;
  packRoot?: string;
  tmlRoot?: string;
  runtime?: unknown;
}
const file = (cwd: string) => join(cwd, ".gamer-agent.local.json");
export function readPaths(cwd: string): Paths {
  try {
    const state: Paths = JSON.parse(readFileSync(file(cwd), "utf8"));
    if (!state || typeof state !== "object" || Array.isArray(state))
      throw new TypeError();
    for (const key of ["gameDir", "tmlDir"] as const) {
      const value = state[key];
      if (typeof value === "string" && value.trim())
        state[key] = expandHome(value);
    }
    if (
      state.tmlDir &&
      state.tmlAssembly &&
      inspect(state.tmlDir, "1281930")?.assembly !== state.tmlAssembly
    ) {
      delete state.tmlAssembly;
      delete state.tmlVersion;
      delete state.tmlBranch;
      delete state.tmlBuild;
      delete state.tmlWorkshopDir;
      delete state.runtime;
    }
    // The desktop path picker only updates gameDir. Discard stale derived values on read.
    if (
      state.gameDir &&
      state.gameAssembly &&
      inspect(state.gameDir, "105600")?.assembly !== state.gameAssembly
    ) {
      delete state.gameAssembly;
      delete state.gameVersion;
      delete state.gameBuild;
      delete state.workshopDir;
      delete state.runtime;
    }
    return state;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw Error("STATE_READ: Check .gamer-agent.local.json", { cause: e });
  }
}
// Adapted from aota-mod-repo@4d2fb22 .pi/lib/game-paths.ts.
const statePath = file;
export function savePaths(cwd: string, patch: Paths): Paths {
  const next = { ...readPaths(cwd), ...patch };
  const file = statePath(cwd);
  const tmp = `${file}.tmp-${process.pid}-${randomUUID()}`;
  let ownsTemp = false;
  try {
    mkdirSync(dirname(file), { recursive: true });
    const fd = openSync(tmp, "wx");
    ownsTemp = true;
    try {
      writeFileSync(fd, `${JSON.stringify(next, null, 2)}\n`);
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, file);
  } catch (cause) {
    if (ownsTemp) {
      try {
        rmSync(tmp, { force: true });
      } catch {
        /* Preserve the original write error. */
      }
    }
    throw new Error(
      `STATE_WRITE_FAILED: Cannot write the workspace state file at ${file}.`,
      { cause },
    );
  }
  return next;
}
export const expandHome = (p: string): string => {
  const t = p.trim();
  if (t !== "~" && !t.startsWith("~/")) return t;
  return join(process.env.HOME ?? process.env.USERPROFILE ?? "", t.slice(2));
};
export function resolveUserPath(cwd: string, path: string): string {
  if (typeof path !== "string" || !path.trim()) {
    throw new Error("INVALID_PATH_INPUT: Supply a nonempty path.");
  }
  return resolve(cwd, expandHome(path));
}
function reg(key: string, value: string) {
  try {
    return execFileSync("reg", ["query", key, "/v", value], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 2000,
      stdio: ["ignore", "pipe", "ignore"],
    })
      .match(/REG_SZ\s+(.+)/)?.[1]
      .trim();
  } catch {
    return undefined;
  }
}
export function saveRoot() {
  const explicit = process.env.TERRARIA_TEST_SAVE;
  if (explicit && isAbsolute(explicit)) return resolve(explicit);
  if (process.platform === "darwin")
    return join(homedir(), "Library/Application Support/Terraria");
  const docs = reg(
    "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Shell Folders",
    "Personal",
  );
  if (!docs || !isAbsolute(docs))
    throw Error("SAVE_ROOT: Cannot locate system Documents");
  return join(docs, "My Games", "Terraria");
}
function parseLibraryFolders(steamRoot: string): string[] {
  try {
    const text = readFileSync(
      join(steamRoot, "steamapps", "libraryfolders.vdf"),
      "utf8",
    );
    const roots: string[] = [];
    const re = /"path"\s+"([^"]+)"/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null)
      roots.push(m[1].replace(/\\\\/g, "\\"));
    return roots;
  } catch {
    return [];
  }
}
function steamRoots() {
  if (process.env.TERRARIA_TEST_STEAM) return [process.env.TERRARIA_TEST_STEAM];
  if (process.platform === "darwin")
    return [join(homedir(), "Library/Application Support/Steam")];
  return [
    reg("HKCU\\Software\\Valve\\Steam", "SteamPath") || "",
    join(process.env.ProgramFiles || "C:/Program Files", "Steam"),
    join(process.env["ProgramFiles(x86)"] || "C:/Program Files (x86)", "Steam"),
  ].filter(Boolean);
}
const text = (p: string) => {
  try {
    return readFileSync(p, "utf8");
  } catch {
    return "";
  }
};
const value = (s: string, key: string) =>
  s.match(new RegExp('"' + key + '"\\s+"([^"]+)"', "i"))?.[1];
const isDir = (p?: string) =>
  p && statSync(p, { throwIfNoEntry: false })?.isDirectory();
function manifest(apps: string, id: string) {
  const s = text(join(apps, "appmanifest_" + id + ".acf"));
  if (value(s, "appid") !== id) return;
  const name = value(s, "installdir");
  if (name && basename(name) === name && ![".", ".."].includes(name))
    return { dir: join(apps, "common", name), build: value(s, "buildid") };
}
// The two observed PE version resources are within 4 KiB of the end.
// Missing or unfamiliar metadata stays unknown.
function productVersion(path: string) {
  const size = statSync(path).size;
  const data = Buffer.alloc(Math.min(65536, size));
  const fd = openSync(path, "r");
  try {
    const n = readSync(fd, data, 0, data.length, size - data.length);
    return data
      .toString("utf16le", 0, n)
      .match(/ProductVersion\0+([0-9][0-9a-zA-Z.+|_-]{2,190})\0/)?.[1];
  } finally {
    closeSync(fd);
  }
}
export function vanillaContentDir(gameDir: string, gameAssembly: string) {
  const assembly = relative(gameDir, gameAssembly);
  const bundle = join("Terraria.app", "Contents");
  if (
    assembly === join(bundle, "Resources", "Terraria.exe") ||
    assembly === join(bundle, "MacOS", "Terraria.exe")
  )
    return join(gameDir, bundle, "Resources", "Content");
  return join(gameDir, "Content");
}
function inspect(dir: string | undefined, id: string) {
  if (!dir || !isAbsolute(dir) || !isDir(dir)) return;
  const files =
    id === "105600"
      ? [
          "Terraria.exe",
          "Terraria.app/Contents/Resources/Terraria.exe",
          "Terraria.app/Contents/MacOS/Terraria.exe",
        ]
      : ["tModLoader.dll"];
  const assembly = files
    .map((f) => join(dir, f))
    .find((p) => statSync(p, { throwIfNoEntry: false })?.isFile());
  if (!assembly) return;
  const apps = resolve(dir, "../.."),
    m = manifest(apps, id);
  const steam =
    m && resolve(m.dir).toLowerCase() === resolve(dir).toLowerCase();
  return {
    dir,
    assembly,
    version: productVersion(assembly),
    build: steam ? m.build : undefined,
    workshop: steam ? join(apps, "workshop/content", id) : undefined,
  };
}
export function paths(
  cwd: string,
  mode: "auto" | "set" | "check",
  params: { gameDir?: string; tmlDir?: string } = {},
  options: { steamRoots?: string[]; save?: string } = {},
) {
  const old = readPaths(cwd),
    warnings: string[] = [];
  const discover = mode !== "check";
  const roots = discover ? (options.steamRoots ?? steamRoots()) : [];
  const libs = new Set(roots);
  for (const root of roots)
    for (const lib of parseLibraryFolders(root)) libs.add(lib);
  function find(id: string, arg?: string, cached?: string) {
    const explicit =
      arg !== undefined ? inspect(resolveUserPath(cwd, arg), id) : undefined;
    if (explicit) return explicit;
    if (arg) {
      if (!discover) return;
      warnings.push("The supplied path for " + (id === "105600" ? "Terraria" : "tModLoader") + " is invalid. The tool will check other paths.");
    }
    const saved = inspect(cached, id);
    if (saved) return saved;
    for (const lib of libs) {
      const apps = join(lib, "steamapps");
      const hit =
        inspect(manifest(apps, id)?.dir, id) ??
        inspect(
          join(apps, "common", id === "105600" ? "Terraria" : "tModLoader"),
          id,
        );
      if (hit) return hit;
    }
  }
  const a = find("105600", params.gameDir, old.gameDir),
    b = find("1281930", params.tmlDir, old.tmlDir);
  if (!a || (!b && params.tmlDir))
    return {
      ok: false,
      text:
        "FAIL: Missing " +
        (!a ? "Terraria.exe" : "tModLoader.dll") +
        ".\nNEXT: Follow the setup-workspace skill to check the installation.",
    };
  const save = options.save ?? saveRoot();
  const next: Paths = {
    gameDir: a.dir,
    gameBuild: a.build,
    gameVersion: a.version,
    gameAssembly: a.assembly,
    workshopDir: a.workshop,
    packRoot: join(save, "ResourcePacks"),
    tmlDir: b?.dir,
    tmlBuild: b?.build ?? b?.version?.split("|")[0],
    tmlVersion: b?.version?.split("|")[0],
    tmlBranch: b?.version?.split("|")[2],
    tmlAssembly: b?.assembly,
    tmlWorkshopDir: b?.workshop,
    tmlRoot: join(save, "tModLoader", "Mods"),
    runtime: old.runtime,
  };
  if (!isDir(a.workshop))
    warnings.push(
      "Terraria Workshop directory unavailable. Subscription status unknown.",
    );
  if (!b) warnings.push("tModLoader unavailable. Vanilla packs are supported.");
  else if (!isDir(b.workshop))
    warnings.push(
      "tModLoader Workshop directory unavailable. Subscription status unknown.",
    );
  if (
    old.gameAssembly !== next.gameAssembly ||
    old.tmlAssembly !== next.tmlAssembly ||
    old.gameDir !== next.gameDir ||
    old.tmlDir !== next.tmlDir ||
    old.gameVersion !== next.gameVersion ||
    old.tmlVersion !== next.tmlVersion ||
    old.tmlBranch !== next.tmlBranch ||
    old.gameBuild !== next.gameBuild ||
    old.tmlBuild !== next.tmlBuild
  )
    next.runtime = undefined;
  const changed = Object.keys(next).some(
    (key) => old[key as keyof Paths] !== next[key as keyof Paths],
  );
  if (
    !discover &&
    changed &&
    params.gameDir === undefined &&
    params.tmlDir === undefined
  )
    return {
      ok: false,
      text: "FAIL: Recorded paths are incomplete or outdated.\nNEXT: Run try_set_game_dir to update the recorded paths. Then run check_game_paths again.",
    };
  if (discover && changed) savePaths(cwd, next);
  const action = !discover
    ? "checked"
    : changed
      ? "recorded"
      : "already correct";
  return {
    ok: true,
    text:
      "PASS: Paths " +
      action +
      ". " +
      JSON.stringify({ ...next, runtime: undefined }) +
      warnings.map((w) => "\nWARN: " + w).join(""),
  };
}
