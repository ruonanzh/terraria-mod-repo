import { createHash, randomUUID } from "node:crypto";
import { basename, dirname, join, resolve } from "node:path";
import {
  readFileSync,
  realpathSync,
  lstatSync,
  readdirSync,
  mkdirSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { readPaths } from "./game-paths.ts";
import { manifest, buildModder } from "./modder-build.ts";
import { modderEnvironment } from "./modder-runtime.ts";
const isExcludedInput = (file: string) =>
  /^(?:\.preview|\.pi-mod\.json|\.git|bin|obj|compile_temp|workshop\.json)$|\.tmod$/i.test(
    file,
  );
import { decodePng } from "./art-png.ts";
import { readDimensions } from "./asset-table.ts";
import { ToolchainError } from "./desktop-dotnet.ts";

export function toolFailure(e: unknown) {
  if (e instanceof Error && e.cause && e.cause !== e) toolFailure(e.cause);
  const code = (e as NodeJS.ErrnoException)?.code;
  if (
    ["EPERM", "EACCES", "ENOSPC", "EIO", "EMFILE", "ETIMEDOUT"].includes(
      String(code),
    ) ||
    /DIAGNOSTIC_BUILD:|HJSON_DEPENDENCY:|STATE_READ:|spawn dotnet/.test(
      String(e),
    )
  )
    throw Error("TOOL_FAILURE: " + String(e).slice(-1500), { cause: e });
}
export function requirePlain(path: string) {
  const s = lstatSync(path, { throwIfNoEntry: false });
  if (s?.isSymbolicLink()) throw Error("LINK: " + path);
  return s;
}
export function project(cwd: string, modDir: string) {
  if (typeof modDir !== "string" || !modDir.trim())
    throw Error("PROJECT: Expected your_mods/<project>");
  const parent = join(resolve(cwd), "your_mods"),
    root = resolve(cwd, modDir);
  if (
    dirname(root) !== parent ||
    !requirePlain(parent)?.isDirectory() ||
    !requirePlain(root)?.isDirectory()
  )
    throw Error("PROJECT: Expected your_mods/<project>");
  // Canonicalize only after rejecting linked projects and linked parents.
  return realpathSync.native(root);
}
export function files(root: string, source = false) {
  const list: string[] = [];
  function walk(sub: string) {
    const path = join(root, sub);
    if (!requirePlain(path)?.isDirectory()) throw Error("DIRECTORY: " + path);
    for (const f of readdirSync(path).sort()) {
      const rel = sub ? sub + "/" + f : f,
        s = requirePlain(join(root, rel));
      if (source && isExcludedInput(f)) continue;
      if (s?.isDirectory()) walk(rel);
      else if (s?.isFile()) list.push(rel);
      else throw Error("Unexpected entry " + rel);
    }
  }
  walk("");
  return list;
}
export function sha(file: string) {
  if (!requirePlain(file)?.isFile()) throw Error("FILE: " + file);
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}
export function treeHash(dir: string, list = files(dir)) {
  return createHash("sha256")
    .update(JSON.stringify(list.map((p) => [p, sha(join(dir, p))])))
    .digest("hex");
}
function input(mod: string) {
  if (["src", "world"].some((f) => requirePlain(join(mod, f))))
    throw Error("Unsupported project entry: src/ or world/");
  const entries = (["pack", "modder"] as const).filter((f) =>
    requirePlain(join(mod, f)),
  );
  if (entries.length !== 1)
    throw Error("Choose exactly one input: pack/ or modder/");
  const kind = entries[0],
    root = join(mod, kind);
  const list = files(root, true).filter(
    (f) =>
      kind === "pack" ||
      (!f.split("/").some((p) => p.startsWith(".") || p === "build") &&
        (f === "manifest.json" ||
          /\.png$/i.test(f) ||
          (!f.startsWith("assets/") && /\.cs$/i.test(f)))),
  );
  if (!list.length) throw Error("Empty project input");
  const meta =
    kind === "modder"
      ? manifest(root)
      : { name: basename(mod), version: "", entry: "" };
  return { kind, root, list, inputHash: treeHash(root, list), ...meta };
}
function outputs(artifact: string, list: string[], entry: string) {
  const actual = files(artifact);
  const expected = [
    entry,
    ...list.filter((f) => f === "manifest.json" || /\.png$/i.test(f)),
  ];
  if (
    actual.length !== expected.length ||
    expected.some((f) => !actual.includes(f))
  )
    throw Error("Unexpected build output");
  return actual;
}
function state(path: string) {
  const requested = resolve(path);
  const mod = project(dirname(dirname(requested)), requested);
  const cwd = dirname(dirname(mod));
  for (const p of ["obj", "obj/validation", "obj/validation/current.json"])
    requirePlain(join(mod, p));
  return { mod, cwd, record: join(mod, "obj/validation/current.json") };
}
function json(path: string) {
  try {
    return JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
  } catch (e) {
    throw Error(path + " " + String(e), { cause: e });
  }
}
function write(record: string, data: unknown) {
  const tmp = record + "." + randomUUID();
  writeFileSync(tmp, JSON.stringify(data, null, 2), { flag: "wx" });
  renameSync(tmp, record);
}
export async function validate(path: string, signal?: AbortSignal) {
  const { mod, cwd, record } = state(path);
  const id = randomUUID(),
    warnings: string[] = [],
    summary: string[] = [],
    notes: string[] = [];
  mkdirSync(dirname(record), { recursive: true });
  write(record, { id, ok: false });
  const paths = readPaths(cwd);
  try {
    signal?.throwIfAborted();
    const { kind, name, version, entry, root, list, inputHash } = input(mod);
    let artifact = root,
      log = "",
      commit = "";
    const { gameAssembly, gameBuild: build } = paths;
    if (!gameAssembly)
      return {
        ok: false,
        text: "PARTIAL: The workspace has no recorded path to the Terraria assembly.\nNEXT: Run try_set_game_dir before validation.",
        warnings,
        errors: ["Missing game assembly"],
      };
    const loaderHash = kind === "modder" ? sha(gameAssembly) : undefined;
    if (kind === "pack") {
      const meta = json(join(root, "pack.json"));
      if (
        !meta?.Name ||
        !meta?.Version ||
        !Number.isInteger(meta.Version.major) ||
        !Number.isInteger(meta.Version.minor)
      )
        throw Error("pack.json: check Name and Version.major/minor");
      if (!list.some((f) => f.startsWith("Content/")))
        throw Error("Empty Content directory");
      const labels = list
        .filter((f) => /^Content\/Localization\/.*\.json$/i.test(f))
        .map((path) => ({ path, data: json(join(root, path)) }));
      if (labels.length) {
        const { checkPackText } = await import("./game-text.ts");
        const result = await checkPackText(cwd, labels, signal);
        summary.push(...result.summary);
        warnings.push(...result.warnings);
        notes.push(...result.notes);
      }
      if (list.some((f) => /^Content\/Localization\/.*\.csv$/i.test(f)))
        notes.push("CSV text replacements were not checked.");
      const tracks = list.filter((f) => /^Content\/Music\//i.test(f));
      if (tracks.length) {
        const { checkPackMusic } = await import("./music.ts");
        const result = await checkPackMusic(cwd, root, tracks, signal);
        summary.push(...result.summary);
        warnings.push(...result.warnings);
        notes.push(...result.notes);
      }
      const assets = list.filter((f) => /^Content\/(Sounds|Fonts)\//i.test(f));
      if (assets.length) {
        const { checkPackXnb } = await import("./pack-xnb.ts");
        const result = await checkPackXnb(root, assets, signal);
        summary.push(...result.summary);
        warnings.push(...result.warnings);
        notes.push(...result.notes);
      }
    }
    const pngs = list.filter((f) => /\.png$/i.test(f));
    const dims =
      kind === "pack" && pngs.some((f) => f.startsWith("Content/Images/"))
        ? await readDimensions(cwd)
        : undefined;
    for (const f of pngs) {
      try {
        const { width, height } = decodePng(readFileSync(join(root, f)));
        if (dims && f.startsWith("Content/Images/")) {
          const key = f.slice(8, -4),
            d = dims.get(key);
          if (!d) warnings.push("Unknown texture key " + key);
          else if (width !== d.width || height !== d.height)
            throw Error(
              "Expected " +
                d.width +
                "x" +
                d.height +
                ", got " +
                width +
                "x" +
                height,
            );
        }
      } catch (e) {
        throw Error(f + " " + String(e), { cause: e });
      }
    }
    if (kind === "modder") {
      if (!list.some((f) => /\.cs$/i.test(f))) throw Error("Missing C# source");
      let env;
      try {
        env = modderEnvironment(cwd);
      } catch (e) {
        toolFailure(e);
        return {
          ok: false,
          text: "PARTIAL: TerrariaModder is unavailable.\nNEXT: Run check_runtime with target=modder.",
          warnings,
          errors: [String(e)],
        };
      }
      commit = env.commit;
      const out = join(dirname(record), id);
      mkdirSync(out);
      artifact = join(out, name);
      await buildModder(env, root, list, artifact, signal);
      outputs(artifact, list, entry);
    }
    signal?.throwIfAborted();
    const artifactHash = kind === "pack" ? inputHash : treeHash(artifact);
    const now = input(mod);
    if (
      now.kind !== kind ||
      now.inputHash !== inputHash ||
      now.name !== name ||
      json(record).id !== id
    )
      throw Error("Validation superseded or source changed");
    write(record, {
      id,
      ok: true,
      kind,
      name,
      mod,
      artifact,
      artifactHash,
      inputHash,
      commit,
      platform: process.platform,
      gameAssembly,
      build,
      loaderHash,
      version,
      log,
    });
    return {
      ok: true,
      text:
        "PASS: " +
        JSON.stringify({ kind, name, artifact, artifactHash, version, log }) +
        summary.map((s) => "\n" + s).join("") +
        warnings.map((w) => "\nWARN: " + w).join("") +
        notes.map((n) => "\nNOTE: " + n).join(""),
      errors: [],
      warnings,
      notes,
    };
  } catch (e) {
    signal?.throwIfAborted();
    if (e instanceof ToolchainError)
      return { ok: false, text: e.message, warnings, errors: [e.message] };
    toolFailure(e);
    const message = (e instanceof Error && e.message.startsWith("Content/")
      ? e.message
      : String(e)).slice(-5000);
    return {
      ok: false,
      text:
        "FAIL: " +
        message +
        "\nNEXT: Correct the reported problem. Then run validate_mod again.",
      errors: [message],
      warnings,
    };
  }
}
export async function verified(path: string) {
  const { mod, record, cwd } = state(path),
    paths = readPaths(cwd);
  const r = json(record),
    source = input(mod);
  if (
    !r.ok ||
    r.mod !== mod ||
    r.kind !== source.kind ||
    r.name !== source.name ||
    r.inputHash !== source.inputHash
  )
    throw Error("Revalidate changed input");
  if (r.kind === "modder") {
    if (r.build !== paths.gameBuild) throw Error("Build changed");
    if (
      !paths.gameAssembly ||
      paths.gameAssembly !== r.gameAssembly ||
      sha(paths.gameAssembly) !== r.loaderHash
    )
      throw Error("Game changed");
    if (
      r.platform !== process.platform ||
      modderEnvironment(cwd).commit !== r.commit
    )
      throw Error("Runtime changed");
    if (
      !/^[a-f0-9-]{36}$/.test(r.id) ||
      r.artifact !== join(dirname(record), r.id, r.name)
    )
      throw Error("Invalid artifact path");
    requirePlain(join(dirname(record), r.id));
    const list = outputs(r.artifact, source.list, source.entry);
    if (treeHash(r.artifact, list) !== r.artifactHash)
      throw Error("Artifact changed");
    return { ...r, ...source, root: r.artifact, list };
  } else if (r.artifact !== source.root || r.artifactHash !== source.inputHash)
    throw Error("Pack changed");
  return { ...r, ...source };
}
