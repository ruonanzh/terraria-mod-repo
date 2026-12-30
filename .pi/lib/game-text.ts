import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readPaths } from "./game-paths.ts";
import { desktopDotnet, desktopEnv, ToolchainError } from "./desktop-dotnet.ts";
import { bundledReader } from "./desktop-helpers.ts";

type Table = Record<string, string>;
type Originals = { available: string[]; tables: Record<string, Table> };
const run = promisify(execFile);

async function originals(
  cwd: string,
  languages: string[],
  signal?: AbortSignal,
): Promise<Originals> {
  const { gameAssembly } = readPaths(cwd);
  if (!gameAssembly)
    throw new ToolchainError(
      "FAIL: Missing Terraria.exe.\nNEXT: Run try_set_game_dir.",
    );
  const host = desktopDotnet();
  const { stdout } = await run(
    host,
    [bundledReader(cwd), "--text", gameAssembly, ...languages],
    {
      cwd,
      signal,
      env: desktopEnv(host),
      windowsHide: true,
      timeout: 30000,
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  const data: Originals = JSON.parse(stdout);
  if (!data.tables["en-US"]) throw Error("Missing en-US");
  return data;
}

// LanguageManager resolves copy commands after loading the selected language.
function value(tables: Originals["tables"], language: string, key: string) {
  const local = tables[language];
  const fallback = local[key] === undefined;
  if (fallback && key.includes("$")) return;
  const english = tables["en-US"];
  const raw = local[key] ?? english[key];
  if (raw === undefined) return;
  let text = raw;
  for (let i = 0; i < 100 && text.includes("{$"); i++) {
    const next = text.replace(
      /\{\$(\w+\.\w+)\}/g,
      (_, ref) => (!fallback ? local[ref] : undefined) ?? english[ref] ?? ref,
    );
    if (next === text) break;
    text = next;
  }
  return { language, text, raw, fallback };
}

type Query = { query: string; language?: string; offset?: number };
export async function findGameText(
  cwd: string,
  { query, language, offset = 0 }: Query,
  signal?: AbortSignal,
) {
  if (typeof query !== "string" || !query.trim())
    throw Error("INVALID_ARGUMENT: Supply a nonempty query.");
  if (!Number.isSafeInteger(offset) || offset < 0)
    throw Error("INVALID_ARGUMENT: offset must be a nonnegative integer.");
  const requested = language === undefined ? ["en-US", "zh-Hans"] : [language];
  let data: Originals;
  try {
    data = await originals(cwd, requested, signal);
  } catch (error) {
    signal?.throwIfAborted();
    return {
      ok: false,
      text:
        error instanceof ToolchainError
          ? error.message
          : "FAIL: Cannot read the original Terraria language files.\nNEXT: Check the installed game files and run check_game_paths.",
    };
  }
  const { available, tables } = data;
  const languages: string[] = [];
  for (const code of requested) {
    const lang = available.find((s) => s.toLowerCase() === code.toLowerCase());
    if (!lang)
      return {
        ok: false,
        text: `FAIL: No language data for ${code} in this build.\nNEXT: Choose one of the available languages: ${available.join(", ")}.`,
      };
    languages.push(lang);
  }

  const keys = new Set(Object.values(tables).flatMap(Object.keys));
  const matches: string[] = [];
  const partial: string[] = [];
  const needle = query.toLowerCase();
  if (keys.has(query)) matches.push(query);
  else
    for (const key of keys) {
      const texts = languages.flatMap((lang) => {
        const row = value(tables, lang, key);
        return row ? [row.raw, row.text] : [];
      });
      if (texts.includes(query)) matches.push(key);
      else if ([key, ...texts].some((s) => s.toLowerCase().includes(needle)))
        partial.push(key);
    }
  const found = (matches.length ? matches : partial).sort();
  const items = found.slice(offset, offset + 10).map((key) => ({
    key,
    values: languages
      .map((lang) => value(tables, lang, key))
      .filter((v) => v !== undefined),
  }));
  const count = found.length;
  const next_offset =
    offset + items.length < count ? offset + items.length : null;
  const lines = [
    `PASS: ${count} ${count === 1 ? "match" : "matches"} in ${languages.join(", ")}.`,
  ];
  for (const { key, values } of items) {
    lines.push(key);
    for (const v of values) {
      lines.push(
        v.language + (v.fallback ? " (fallback: en-US)" : "") + ": " + v.text,
      );
      if (v.raw !== v.text) lines.push(`Raw (${v.language}): ${v.raw}`);
    }
  }
  if (next_offset !== null) lines.push("next_offset: " + next_offset);
  return {
    ok: true,
    count,
    items,
    languages,
    offset,
    next_offset,
    text: lines.join("\n"),
  };
}

function object(data: unknown): data is Record<string, unknown> {
  return !!data && typeof data === "object" && !Array.isArray(data);
}

function replacements(path: string, data: unknown) {
  const invalid = () =>
    Error(`${path}: Expected a JSON object with text categories and entries.`);
  if (!object(data)) throw invalid();
  const result = new Map<string, string>();
  for (const [category, group] of Object.entries(data)) {
    if (!object(group)) throw invalid();
    for (const [entry, text] of Object.entries(group)) {
      if (typeof text !== "string") throw invalid();
      result.set(category + "." + entry, text);
    }
  }
  return result;
}

function placeholders(text: string) {
  return new Set(
    text.match(/(?<!\{)\{(?:\d+|(?:\?!?)?[a-zA-Z][\w.]*)\}(?!\})/g),
  );
}

export async function checkPackText(
  cwd: string,
  entries: { path: string; data: unknown }[],
  signal?: AbortSignal,
) {
  const warnings: string[] = [],
    notes: string[] = [],
    summary: string[] = [];
  if (!entries.length) return { warnings, notes, summary };
  const files = entries.map(({ path, data }) => ({
    path,
    values: replacements(path, data),
    name: path.slice("Content/Localization/".length),
  }));
  let data: Originals;
  try {
    data = await originals(
      cwd,
      files.map((f) => f.name),
      signal,
    );
  } catch {
    signal?.throwIfAborted();
    notes.push(
      "Original text checks were unavailable. Only JSON structure was checked.",
    );
    return { warnings, notes, summary };
  }
  const counts = new Map<string, number>();
  for (const { path, values, name } of files) {
    const lang = data.available.find((s) =>
      name.toLowerCase().startsWith(s.toLowerCase()),
    );
    if (!lang) {
      warnings.push(
        `${path}: No matching game language. Terraria may ignore this file.`,
      );
      continue;
    }
    counts.set(lang, (counts.get(lang) ?? 0) + values.size);
    for (const [key, text] of values) {
      const original = value(data.tables, lang, key);
      if (!original) {
        if (!key.includes("$"))
          warnings.push(
            `${path}: Unknown text key ${key}. The replacement may have no effect.`,
          );
        continue;
      }
      // Another entry can supply the parameters of a copy command.
      if (text.includes("{$")) continue;
      const expected = placeholders(original.text),
        actual = placeholders(text);
      for (const token of expected)
        if (!actual.has(token))
          warnings.push(`${path}: Check ${key}. Missing placeholder ${token}.`);
      for (const token of actual)
        if (!expected.has(token))
          warnings.push(
            `${path}: Check ${key}. Unexpected placeholder ${token}.`,
          );
    }
  }
  for (const [lang, n] of counts)
    summary.push(`Text: ${n} entries checked in ${lang}.`);
  return { warnings, notes, summary };
}
