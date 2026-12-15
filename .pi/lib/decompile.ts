import { homedir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";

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
const compiling = new Map<string, Promise<unknown>>();
async function probe(
  project: string,
  file: string,
  args: string[],
  signal?: AbortSignal,
) {
  if (!compiling.has(project)) {
    compiling.set(
      project,
      run(
        "dotnet",
        ["build", project, "-c", "Release", "-p:NuGetAudit=false"],
        { windowsHide: true },
      ).finally(() => compiling.delete(project)),
    );
  }
  await compiling.get(project);
  const { stdout } = await run(
    "dotnet",
    [
      "--roll-forward",
      "Major",
      join(project, "bin/Release/net8.0/api-probe.dll"),
      "--managed",
      dirname(file),
      "--dll",
      basename(file),
      ...args,
    ],
    { signal, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
  );
  return stdout;
}
export interface Query {
  source: "vanilla" | "tml";
  action: string;
  target?: string;
  member?: string;
  offset?: number;
  limit?: number;
}
export const cacheRoot = join(
  homedir(),
  ".gamer-agent-pi/decompiled/terraria-mod-repo",
);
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
    limit = 50,
  } = q;
  if (!["vanilla", "tml"].includes(source)) throw Error("Invalid source");
  const project = join(cwd, "tools/api-probe");
  const key = {
    source,
    build: build ?? "unknown",
    coverage: [basename(file)],
    sha256: await hash(file),
    probe: await Promise.all(
      [
        "Program.cs",
        "api-probe.csproj",
        ...readdirSync(join(project, "lib"))
          .filter((f) => f.endsWith(".dll"))
          .sort()
          .map((f) => "lib/" + f),
      ].map((f) => hash(join(project, f))),
    ),
  };
  const label = [source, key.build, basename(file), key.sha256].join(" ");
  if (!cached) {
    if (!["search", "members", "decompile", "il", "strings"].includes(action))
      throw Error("Invalid API action");
    const args = [
      "--action",
      action,
      "--limit",
      String(limit),
      "--offset",
      String(offset),
    ];
    if (target) args.push("--target", target);
    if (member) args.push("--member", member);
    if (args.some((a, i) => i % 2 && a.startsWith("--")))
      throw Error("Invalid option value");
    const output = await probe(project, file, args, signal);
    if (output.includes("# ERROR:")) throw Error(output);
    return label + "\n" + output;
  }

  const dir = join(root, source);
  let manifest;
  try {
    manifest = JSON.parse(await readFile(join(dir, "MANIFEST.json"), "utf8"));
  } catch {}
  const state =
    manifest && listTree(dir).length !== manifest.summary?.files
      ? "stale"
      : freshness(key, manifest);
  if (action === "status")
    return label + " " + state + "\n" + JSON.stringify(manifest ?? null);
  if (action !== "dump" && !target.trim()) throw Error("Provide target");
  if (action === "body" && !member.trim()) throw Error("Provide member");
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
    } catch (e) {
      throw Error(
        "Rebuild failed. Previous cache: " + state + ". " + String(e),
      );
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }
  if (action === "dump") return JSON.stringify(manifest);
  const header = label + " files=" + manifest.summary.files + "\n";
  if (action === "search") {
    const hits: string[] = [];
    for (const path of listTree(dir)) {
      signal?.throwIfAborted();
      const lines = (await readFile(join(dir, path), "utf8")).split("\n");
      for (const [i, line] of lines.entries())
        if (line.toLowerCase().includes(target.toLowerCase())) {
          hits.push(path + ":" + (i + 1) + " " + line.trim());
          if (hits.length > limit)
            return header + hits.slice(0, limit).join("\n") + "\n... truncated";
        }
    }
    return header + (hits.join("\n") || "0 matches");
  }
  const path = findTypeFile(dir, target);
  if (!path) throw Error("Type missing or ambiguous. Use search.");
  const code = await readFile(join(dir, path), "utf8");
  const body =
    action === "body"
      ? extractMethod(code, member)
          .map((m) => m.text)
          .join("\n")
      : code;
  if (!body) throw Error("Member missing. Check type.");
  return (
    header +
    path +
    " offset=" +
    offset +
    "\n" +
    body.split("\n").slice(offset).join("\n")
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
  const short = typeName.split(".").pop()!.toLowerCase();
  const files = listTree(dir);
  const exact = files.find((f) => f.toLowerCase() === `${wanted}.cs`);
  if (exact) return exact;
  const suffix = files.find((f) => f.toLowerCase().endsWith(`/${wanted}.cs`));
  if (suffix) return suffix;
  const byShort = files.filter((f) => f.toLowerCase().endsWith(`/${short}.cs`));
  return byShort.length === 1 ? byShort[0] : null;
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
export function extractMethod(
  source: string,
  member: string,
  limit = 20,
): MethodBlock[] {
  const lines = source.split("\n");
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
  for (let i = 0; i < lines.length && blocks.length < limit; i++) {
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

export function truncate(text: string, maxLines = 200) {
  const body = text.split("\n", maxLines).join("\n");
  const bytes = Buffer.from(body);
  if (bytes.length <= 48000 && body === text) return text;
  return bytes.subarray(0, 48000).toString() + "\n... truncated";
}
