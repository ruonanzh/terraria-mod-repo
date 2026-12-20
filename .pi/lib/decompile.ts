import { homedir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

import { dotnetToolPathEnv, dotnetPath } from "./runtime.ts";
import { inspectPage } from "./inspect-page.ts";
const run = promisify(execFile);
export function freshness(key: object, manifest: any) {
  return !manifest
    ? "missing"
    : isDeepStrictEqual(key, manifest.key)
      ? "fresh"
      : "stale";
}
const hash = async (path: string) =>
  createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
const failedRebuilds = new Map<string, { key: object; message: string }>();
const compiling = new Map<string, Promise<unknown>>();

function probeInputs(project: string) {
  return [
    ...readdirSync(project).filter((name) => /\.(cs|csproj)$/i.test(name)),
    ...readdirSync(join(project, "lib"), { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => "lib/" + entry.name),
  ].sort();
}

// Adapted from escape-from-duckov-mod/.pi/lib/probe.ts.
function probeUpToDate(project: string, dll: string) {
  const output = dirname(dll);
  const stem = dll.slice(0, -4);
  try {
    const built = statSync(dll).mtimeMs;
    const config = JSON.parse(
      readFileSync(stem + ".runtimeconfig.json", "utf8"),
    );
    if (config.runtimeOptions?.tfm !== basename(output)) return false;
    const deps = JSON.parse(readFileSync(stem + ".deps.json", "utf8"));
    const assets = deps.targets[deps.runtimeTarget.name] as Record<
      string,
      { runtime?: object }
    >;
    for (const asset of Object.values(assets)) {
      for (const name of Object.keys(asset.runtime ?? {})) {
        if (!existsSync(join(output, name))) return false;
      }
    }
    return probeInputs(project).every(
      (name) => statSync(join(project, name)).mtimeMs <= built,
    );
  } catch {
    return false;
  }
}

async function probe(
  project: string,
  file: string,
  args: string[],
  signal?: AbortSignal,
) {
  const cwd = dirname(dirname(project));
  const dotnet = await dotnetPath(cwd);
  const dll = join(project, "bin/Release/net8.0/api-probe.dll");
  if (!compiling.has(project) && !probeUpToDate(project, dll)) {
    compiling.set(
      project,
      run(dotnet, ["build", project, "-c", "Release", "-p:NuGetAudit=false"], {
        cwd,
        env: { ...process.env, ...dotnetToolPathEnv },
        windowsHide: true,
      }).finally(() => compiling.delete(project)),
    );
  }
  await compiling.get(project);
  const { stdout } = await run(
    dotnet,
    [dll, "--managed", dirname(file), "--dll", basename(file), ...args],
    {
      env: { ...process.env, ...dotnetToolPathEnv },
      signal,
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  return stdout;
}
export interface Query {
  source: "vanilla" | "modder";
  action: string;
  target?: string;
  member?: string;
  access?: string;
  context?: number;
  offset?: number;
  limit?: number;
}
interface ReferenceResult {
  targets: string[];
  total: number;
  rows: { text: string; sites: number }[];
}

export function referencePage(
  label: string,
  access: string,
  offset: number,
  { targets, total, rows }: ReferenceResult,
) {
  return inspectPage(
    offset,
    rows.length,
    offset + rows.length < total,
    (shown, capped, compact) => {
      const visible = rows.slice(0, shown);
      const sites = visible.reduce((sum, row) => sum + row.sites, 0);
      const next = capped ? offset + shown : "none";
      const lines = [
        label,
        ...targets.map((signature) => "# Target: " + signature),
        "# Access: " + access,
        `# References: groups_returned=${shown}, sites_returned=${sites} (sum of count on this page)`,
        `# Page: returned=${shown}, total=${total}, offset=${offset}, next_offset=${next}`,
        ...visible.map((row) => row.text),
      ];
      if (total === 0)
        lines.push(
          "NOTE: Zero static references do not prove the member is unused.",
        );
      else if (offset >= total)
        lines.push(`No more results at offset=${offset}.`);
      else if (compact) {
        // A single group exceeds the page. Keep whole offsets and both signatures.
        const row = lines.pop()!;
        const note =
          "NOTE: IL offsets for this group were truncated to fit the output limit.";
        const tail = capped ? `\nNext page: offset=${next}.` : "";
        const available =
          48000 -
          Buffer.byteLength("PASS: " + lines.join("\n") + "\n\n" + note + tail);
        lines.push(
          row.replace(/IL_[0-9A-F]+(?:,IL_[0-9A-F]+)+/, (positions) => {
            const end =
              available - (Buffer.byteLength(row) - positions.length) - 4;
            return (
              positions.slice(0, Math.max(0, positions.lastIndexOf(",", end))) +
              ",..."
            );
          }),
          note,
        );
      }
      return lines.join("\n");
    },
    "PASS: ",
    Infinity,
  );
}

export const cacheRoot = join(
  homedir(),
  ".gamer-agent-pi/decompiled/terraria-mod-repo",
);
import { readPaths } from "./game-paths.ts";
import { modderEnvironment } from "./modder-runtime.ts";

export function inspectionInput(cwd: string, source: string) {
  if (source === "modder") {
    try {
      const { coreDll, commit } = modderEnvironment(cwd);
      return { file: coreDll, build: commit };
    } catch {
      return {};
    }
  }
  if (source !== "vanilla") throw Error("INVALID_SOURCE: Invalid source");
  const p = readPaths(cwd);
  return {
    file: p.gameAssembly,
    build: [p.gameBuild, p.gameVersion].filter(Boolean).join(" ") || undefined,
  };
}

export async function inspect(
  cwd: string,
  file: string,
  build: string | undefined,
  q: Query,
  cached: boolean,
  signal?: AbortSignal,
  root = cacheRoot,
) {
  const {
    source,
    action,
    target = "",
    member = "",
    offset = 0,
    limit = cached && action === "search" ? 50 : 200,
  } = q;
  if (source === "modder") {
    if (cached) {
      const { sourceDir, commit } = modderEnvironment(cwd);
      const dir = join(sourceDir, "src");
      const header = "modder " + commit + " " + dir;
      if (action === "status") return header;
      if (action !== "search" || !target.trim())
        throw Error("Use search with target or status for fork sources.");
      return (
        header +
        "\n" +
        (await searchCode(
          dir,
          target,
          limit,
          q.context,
          signal,
          offset,
          "PASS: " + header + "\n",
        ))
      );
    }
    if (!["search", "members"].includes(action))
      throw Error("Use search or members for Core.");
  } else if (source !== "vanilla") throw Error("Invalid source");
  const project = join(cwd, "tools/api-probe");
  const key = {
    source,
    build: build ?? "unknown",
    coverage: [basename(file)],
    sha256: await hash(file),
    probe: await Promise.all(
      probeInputs(project).map((name) => hash(join(project, name))),
    ),
  };
  const label = [source, key.build, basename(file), key.sha256].join(" ");
  if (!cached) {
    if (
      ![
        "search",
        "members",
        "decompile",
        "il",
        "strings",
        "references",
      ].includes(action)
    )
      throw Error("Invalid API action");
    const paged = action === "search" || action === "strings";
    // Even empty lines need a separator. Bound the probe request before converting to Int32.
    const capacity = Math.min(limit, 48000);
    const probeLimit =
      paged || action === "references" ? capacity : capacity + 1;
    const args = [
      "--action",
      action,
      "--limit",
      String(probeLimit),
      "--offset",
      String(offset),
    ];
    if (target) args.push("--target", target);
    if (member) args.push("--member", member);
    const access = q.access ?? "all";
    if (action === "references") args.push("--access", access);
    if (args.some((a, i) => i % 2 && a.startsWith("--")))
      throw Error("Invalid option value");
    if (action === "references") {
      const result = JSON.parse(await probe(project, file, args, signal));
      switch (result.status) {
        case "ok":
          return referencePage(label, access, offset, result);
        case "missing":
          return { missingReference: true as const };
        case "ambiguous":
          throw Error(
            "INVALID_ARGUMENT: Use the full declaring type name and a separate member name for references.",
          );
        case "invalid":
          throw Error(
            "INVALID_ARGUMENT: The requested access does not apply to this member.",
          );
        default:
          throw Error("Invalid probe reference response");
      }
    }
    // STS2@6a9e411 inspect-game-api.ts: preserve stdout on a normal type miss.
    const query = async () => {
      try {
        return await probe(project, file, args, signal);
      } catch (error) {
        const { code, stdout } = error as { code?: number; stdout?: string };
        if (code === 1 && stdout?.startsWith("# ERROR: no result for target="))
          return stdout;
        throw error;
      }
    };
    let output = await query();
    const missingTarget = output.startsWith("# ERROR: no result for target=");
    const emptySearch = /^# (search|strings): 0 match\(es\)/.test(output);
    if (missingTarget || emptySearch) {
      // The probe prints the spelling hint on line four, even for a one-line query.
      if (missingTarget && probeLimit < 4) {
        args[3] = "4";
        output = await query();
      }
      const suggestions = output
        .split("\n")
        .filter((line) => line.startsWith("#   did you mean:"))
        .map((line) => line.replace("#   did you mean:", "").trim())
        .slice(0, 2);
      return {
        label,
        suggestions,
        emptyList: emptySearch || action === "members",
      };
    }
    if (output.includes("# ERROR:")) throw Error(output);
    const [header, ...rows] = output.replace(/\r?\n$/, "").split(/\r?\n/);
    let remaining = rows.length;
    if (paged) {
      const match = header.match(/\((\d+) (?:match\(es\)|string\(s\))\)$/);
      if (!match) throw Error("Invalid probe page header");
      remaining = Math.max(0, Number(match[1]) - offset);
    }
    if (offset > 0 && remaining === 0)
      return [label, header, `No more results at offset=${offset}.`].join("\n");
    const count = Math.min(capacity, rows.length, remaining);
    // The API already limits body rows. Only the byte budget can shorten a page.
    return inspectPage(
      offset,
      count,
      count < remaining,
      (shown) => [label, header, ...rows.slice(0, shown)].join("\n"),
      "PASS: ",
      Infinity,
    );
  }

  const dir = join(root, source);
  let manifest;
  try {
    manifest = JSON.parse(await readFile(join(dir, "MANIFEST.json"), "utf8"));
  } catch {}
  const state =
    manifest &&
    (manifest.summary?.failed > 0 ||
      listTree(dir).length !== manifest.summary?.files)
      ? "stale"
      : freshness(key, manifest);
  if (action === "status")
    return label + " " + state + "\n" + JSON.stringify(manifest ?? null);
  if (action !== "dump" && !target.trim()) throw Error("Provide target");
  if (action === "body" && !member.trim()) throw Error("Provide member");
  const cache = resolve(dir);
  const rebuildKey = { file: resolve(file), key };
  const failure = failedRebuilds.get(cache);
  if (failure) {
    if (state === "fresh" || !isDeepStrictEqual(failure.key, rebuildKey))
      failedRebuilds.delete(cache);
    else if (action !== "dump") throw Error(failure.message);
  }
  if (action === "dump" || state !== "fresh") {
    await mkdir(root, { recursive: true });
    const tmp = await mkdtemp(join(root, source + "-"));
    const backup = tmp + "-old";
    try {
      const output = await probe(
        project,
        file,
        ["--action", "dump", "--out", tmp],
        signal,
      );
      const summary = JSON.parse(
        output.match(/^# summary (.+)$/m)?.[1] ?? "null",
      );
      if (
        !summary?.files ||
        summary.failed ||
        summary.sha256 !== key.sha256 ||
        listTree(tmp).length !== summary.files
      )
        throw Error(String(listTree(tmp).length) + " " + output);
      manifest = {
        key,
        summary,
        tool: output.split("\n")[0].trim(),
        created: new Date().toISOString(),
      };
      await writeFile(
        join(tmp, "MANIFEST.json"),
        JSON.stringify(manifest, null, 2),
      );
      if (existsSync(dir)) await rename(dir, backup);
      try {
        await rename(tmp, dir);
      } catch (e) {
        if (existsSync(backup)) await rename(backup, dir);
        throw e;
      }
      await rm(backup, { recursive: true, force: true });
      failedRebuilds.delete(cache);
    } catch (e) {
      const message =
        "Rebuild failed. Previous cache: " + state + ". " + String(e);
      if (!signal?.aborted && !(e instanceof Error && e.name === "AbortError"))
        failedRebuilds.set(cache, { key: rebuildKey, message });
      throw Error(message);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }
  if (action === "dump") return JSON.stringify(manifest);
  const header = label + " files=" + manifest.summary.files + "\n";
  if (action === "search") {
    return (
      header +
      (await searchCode(
        dir,
        target,
        limit,
        q.context,
        signal,
        offset,
        "PASS: " + header,
      ))
    );
  }
  const path = findTypeFile(dir, target);
  if (!path)
    throw Error(
      "The tool could not identify a unique type. Run inspect_game_code with action=search.",
    );
  const code = await readFile(join(dir, path), "utf8");
  let title = path,
    body = code;
  if (action === "body") {
    const hits = extractMethod(code, member);
    if (!hits.length) {
      const listed = takeCapped(listMembers(code, 61), 60);
      throw Error(
        "The tool found no matching method in this type. Check the type and member names.\n" +
          memberListHeader(listed.hits.length, listed.capped) +
          "\n" +
          listed.hits.join("\n"),
      );
    }
    title = bodyHeader(path, member, hits.length);
    body = hits.map((h) => h.text).join("\n\n");
  }
  const lines = body.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  if (offset > 0 && offset >= lines.length)
    return (
      header + title + ` offset=${offset}\nNo more results at offset=${offset}.`
    );
  const count = Math.min(limit, lines.length - offset);
  return inspectPage(
    offset,
    count,
    offset + count < lines.length,
    (shown) =>
      header +
      [
        title + " offset=" + offset,
        ...lines.slice(offset, offset + shown),
      ].join("\n"),
    "PASS: ",
    Infinity,
  );
}
// STS2 decompile.ts: top-level type lookup and declaration extraction.
export function listTree(dir: string, depth = 0, prefix = ""): string[] {
  if (depth > 12 || !existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory())
      out.push(...listTree(join(dir, entry.name), depth + 1, rel));
    else if (entry.name.endsWith(".cs")) out.push(rel);
  }
  return out;
}
export function findTypeFile(dir: string, typeName: string): string | null {
  const wanted = typeName.trim().replace(/\./g, "/").toLowerCase();
  const files = listTree(dir);
  const exact = files.find((f) => f.toLowerCase() === `${wanted}.cs`);
  if (exact) return exact;
  const matches = files.filter((f) =>
    f.toLowerCase().endsWith(`/${wanted}.cs`),
  );
  return matches.length === 1 ? matches[0] : null;
}
export interface MethodBlock {
  signature: string;
  text: string;
}

const DECL_START =
  /^(public|private|protected|internal|static|sealed|abstract|override|virtual|async|readonly|event|partial|extern|unsafe|new|const)\b/;

/**
 * Cut one member out of a decompiled file: the declaration through its matching
 * brace. Only declarations are matched, never call sites, so asking for a method
 * name does not return the places that call it. Overloads all come back.
 */
export function extractMethod(source: string, member: string): MethodBlock[] {
  const lines = source.split(/\r?\n/);
  const needle = member.toLowerCase();
  // A plain identifier must match as a word, so "Capacity" does not match
  // "CapacityHash". Anything with spaces or punctuation stays a substring test.
  const matcher = /^[a-z0-9_.<>$]+$/.test(needle)
    ? new RegExp(`\\b${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`)
    : null;
  const matches = (text: string): boolean =>
    matcher
      ? matcher.test(text.toLowerCase())
      : text.toLowerCase().includes(needle);
  const blocks: MethodBlock[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!DECL_START.test(lines[i].trim())) continue;
    // A signature may wrap; look a few lines ahead for the name before giving up.
    let head = "";
    let last = i;
    for (; last < Math.min(i + 5, lines.length); last++) {
      head += `${lines[last]} `;
      if (/[{(;]|=>/.test(lines[last])) break;
    }
    // Only the part before the body counts: a name that appears after `=>`, `=`
    // or `(` is a reference (a property that returns PortraitPath is not
    // PortraitPath). String literals are stripped for the same reason.
    const declarator = head
      .split(/=>|[({;=]/)[0]
      .replace(/"(?:[^"\\]|\\.)*"/g, '""');
    if (!matches(declarator)) {
      i = last;
      continue;
    }
    const body: string[] = [];
    let depth = 0;
    let opened = false;
    for (let k = i; k < lines.length; k++) {
      body.push(lines[k]);
      for (const ch of lines[k]) {
        if (ch === "{") {
          depth += 1;
          opened = true;
        } else if (ch === "}") {
          depth -= 1;
        }
      }
      if (opened && depth === 0) break;
      if (
        !opened &&
        (lines[k].trimEnd().endsWith(";") || lines[k].includes("=>"))
      )
        break;
    }
    blocks.push({ signature: lines[i].trim(), text: body.join("\n") });
    i += body.length - 1;
  }
  return blocks;
}

export { truncateInspect as truncate } from "./tool-output.ts";

// STS2@6a9e411 dump reader, with asynchronous, cancellable tree search.
export interface TreeHit {
  file: string;
  line: number;
  text: string;
  nearby?: { first: number; lines: string[] };
}

/** Search the tree for a name: file paths first, then lines. */
export async function searchTree(
  dir: string,
  query: string,
  limit = 50,
  signal?: AbortSignal,
  context = 0,
  offset = 0,
) {
  const needle = query.toLowerCase();
  const hits: TreeHit[] = [];
  let skipped = 0;
  const files = listTree(dir);
  for (const rel of files) {
    signal?.throwIfAborted();
    if (rel.toLowerCase().includes(needle)) {
      if (skipped < offset) {
        skipped++;
        continue;
      }
      hits.push({ file: rel, line: 0, text: "" });
      if (hits.length >= limit) return { hits, skipped };
    }
  }
  for (const rel of files) {
    signal?.throwIfAborted();
    const lines = (await readFile(join(dir, rel), "utf8")).split(/\r?\n/);
    if (lines.at(-1) === "") lines.pop();
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].toLowerCase().includes(needle)) continue;
      if (skipped < offset) {
        skipped++;
        continue;
      }
      const hit: TreeHit = {
        file: rel,
        line: i + 1,
        text: context > 0 ? lines[i] : lines[i].trim(),
      };
      if (context > 0) {
        const start = Math.max(0, i - context);
        hit.nearby = {
          first: start + 1,
          lines: lines.slice(start, i + context + 1),
        };
      }
      hits.push(hit);
      if (hits.length >= limit) return { hits, skipped };
    }
  }
  return { hits, skipped };
}

/** Group by absolute path. Context never consumes a hit or repeats overlapping lines. */
export async function searchCode(
  dir: string,
  target: string,
  limit: number,
  context = 0,
  signal?: AbortSignal,
  offset = 0,
  prefix = "",
): Promise<string> {
  // Each hit needs at least "\n1: " or a longer path line, even without context.
  const capacity = Math.min(limit, Math.floor(48000 / 4));
  const page = await searchTree(
    dir,
    target,
    capacity + 1,
    signal,
    context,
    offset,
  );
  if (!page.hits.length && page.skipped)
    return `No more results at offset=${offset}.`;
  const { hits, capped } = takeCapped(page.hits, capacity);
  return inspectPage(
    offset,
    hits.length,
    capped,
    (shown, _cut, compact) =>
      renderSearch(dir, target, hits.slice(0, shown), compact),
    prefix,
    Infinity,
  );
}

function renderSearch(
  dir: string,
  target: string,
  hits: TreeHit[],
  compact = false,
): string {
  const files = new Map<string, Map<number, string>>();
  for (const hit of hits) {
    let rows = files.get(hit.file);
    if (!rows) {
      rows = new Map();
      files.set(hit.file, rows);
    }
    if (!hit.line) continue;
    if (hit.nearby && !compact) {
      const { first, lines } = hit.nearby;
      for (let i = 0; i < lines.length; i++) {
        const n = first + i;
        if (!rows.has(n)) rows.set(n, n + "- " + lines[i]);
      }
    }
    rows.set(hit.line, hit.line + ": " + hit.text);
  }
  const output = [searchHeader(target, hits.length, files.size)];
  if (!hits.length) output.push("0 matches");
  for (const [file, rows] of files) {
    output.push("Path: " + resolve(dir, file), ...rows.values());
  }
  return output.join("\n");
}

/**
 * Ask a search for one hit more than you show. A list that ended and a list that
 * was cut then differ, and the header can say which one it is.
 */
export function takeCapped<T>(
  hits: T[],
  limit: number,
): { hits: T[]; capped: boolean } {
  return { hits: hits.slice(0, limit), capped: hits.length > limit };
}

/** First line of a tree search. Only files seen before the cap are counted. */
export function searchHeader(
  target: string,
  matches: number,
  files: number,
): string {
  return `# search "${target}": ${matches} match(es) in ${files} file(s)`;
}

/** First line of one member's bodies. */
export function bodyHeader(
  rel: string,
  member: string | undefined,
  blocks: number,
): string {
  return `# ${rel}${member ? ` :: ${member}` : ""}: ${blocks} block(s)`;
}

/** Heading of the member list a failed body lookup returns. */
export function memberListHeader(
  members: number,
  capped: boolean,
  limit = 60,
): string {
  const cut = capped
    ? ` - capped at ${limit} members. Search for the member instead`
    : "";
  return `# members in this file: ${members} listed${cut}`;
}
/** Declaration-shaped lines: what a reader can ask for by name. */
export function listMembers(source: string, limit = 60): string[] {
  const out: string[] = [];
  for (const line of source.split("\n")) {
    const t = line.trim();
    if (
      !/^(public|private|protected|internal|static|sealed|abstract|override|virtual|async|readonly|event|partial)\b/.test(
        t,
      )
    )
      continue;
    if (!/[(=>]/.test(t)) continue;
    if (/\b(class|struct|interface|enum|delegate)\b/.test(t)) continue;
    out.push(`  ${t}`);
    if (out.length >= limit) break;
  }
  return out;
}
