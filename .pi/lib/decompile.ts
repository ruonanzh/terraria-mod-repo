import { basename, dirname, join } from "node:path";
import { existsSync } from "node:fs";
import { createCodeInspector } from "../../vendor/csharp-game-inspector/extensions/inspect-game-code.ts";
import { createApiInspector } from "../../vendor/csharp-game-inspector/extensions/inspect-game-api.ts";
import {
  loadConfig,
  searchPage,
} from "../../vendor/csharp-game-inspector/lib/decompile.ts";
import {
  INSPECT_BYTES,
  pageLine,
} from "../../vendor/csharp-game-inspector/lib/inspection-results.ts";
import {
  invalidProbeFile,
  probeDll,
} from "../../vendor/csharp-game-inspector/lib/probe.ts";
import type { Progress } from "../../vendor/csharp-game-inspector/lib/host.ts";
import type { InspectorResult } from "../../vendor/csharp-game-inspector/lib/structured.ts";
import { readPaths, expandHome } from "./game-paths.ts";
import { modderEnvironment } from "./modder-runtime.ts";
import { runtimePath, ensureProbe, managedRunner } from "./probe.ts";
import { validateInspectArgs } from "./inspect-args.ts";

// Pi can hold more than one copy of the extension during reloads.
const chainSlot = Symbol.for("terraria-mod-repo.dump.chains");
const host = globalThis as typeof globalThis & {
  [chainSlot]?: Map<string, Promise<unknown>>;
};
const chains = (host[chainSlot] ??= new Map<string, Promise<unknown>>());
function serialize<T>(key: string, task: () => Promise<T>): Promise<T> {
  const prev = chains.get(key) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  chains.set(key, next);
  const cleanup = () => {
    if (chains.get(key) === next) chains.delete(key);
  };
  next.then(cleanup, cleanup);
  return next;
}

type Source = "vanilla" | "modder";

export function inspectionInput(cwd: string, source: Source) {
  if (source === "modder") {
    try {
      const { coreDll, commit, sourceDir } = modderEnvironment(cwd);
      return { file: coreDll, build: commit, dir: join(sourceDir, "src") };
    } catch {
      return {};
    }
  }
  const p = readPaths(cwd);
  return {
    file: p.gameAssembly,
    build: [p.gameBuild, p.gameVersion].filter(Boolean).join(" ") || undefined,
    dir: p.gameDir,
  };
}

function missing(action: string, source: Source, code = false) {
  const message =
    source === "vanilla"
      ? "FAIL: Missing Terraria.exe.\nNEXT: Run try_set_game_dir."
      : "FAIL: Missing TerrariaModder " +
        (code ? "source" : "Core") +
        ".\nNEXT: Run install_runtime with target=modder for a code mod.";
  return {
    content: [{ type: "text" as const, text: message }],
    details: { ok: false, source },
    structuredContent: {
      status: "FAIL",
      action,
      message,
    } satisfies InspectorResult,
  };
}

type ApiQuery = Parameters<ReturnType<typeof createApiInspector>>[0] & {
  source?: Source;
};
export async function inspectApi(
  cwd: string,
  q: ApiQuery,
  signal?: AbortSignal,
) {
  validateInspectArgs("api", q);
  signal?.throwIfAborted();
  const { source = "vanilla", ...params } = q;
  const { file, build } = inspectionInput(cwd, source);
  if (!file || !existsSync(file)) return missing(q.action, source);
  const root = dirname(file);
  const game = source === "modder" ? readPaths(cwd).gameAssembly : undefined;
  const inspector = createApiInspector({
    runAsync: managedRunner(signal),
    probeDll,
    invalidProbeFile,
    dotnetPath: runtimePath,
    groupLabels: [],
    missingTargetHint: "NEXT: Run try_set_game_dir.",
    selectSources: () => ({
      requested: 1,
      notes: [],
      sources: [
        {
          label: source,
          assembly: basename(file, ".dll"),
          dllPath: file,
          root,
          version: build ?? null,
        },
      ],
      resolverDirectories: game ? [dirname(game), join(root, "deps")] : [],
    }),
  });
  const result = await inspector(params, { cwd });
  signal?.throwIfAborted();
  return { ...result, details: { ...result.details, source, build } };
}

type CodeQuery = Parameters<ReturnType<typeof createCodeInspector>>[0] & {
  source?: Source;
};

// Core ships the original C# files. Search these without building a dump.
export function forkSource(
  dir: string,
  build: string,
  q: CodeQuery,
): {
  content: { type: "text"; text: string }[];
  details: Record<string, unknown>;
  structuredContent: InspectorResult;
} {
  const { action, offset = 0, limit = 50, context = 0 } = q;
  const header = "PASS: modder " + build + " " + dir;
  const details = { source: "modder", build, ok: true };
  if (action === "status")
    return {
      content: [{ type: "text" as const, text: header }],
      details,
      structuredContent: {
        action,
        status: "PASS",
        path: dir,
        message: header,
      } satisfies InspectorResult,
    };
  const pageBudget = pageLine({
    returned: limit,
    offset,
    next_offset: Number.MAX_SAFE_INTEGER,
  });
  const { text, rows, returned, nearby, next, files } = searchPage(
    dir,
    q.target!,
    offset,
    limit,
    context,
    INSPECT_BYTES - Buffer.byteLength(header + "\n" + pageBudget + "\n"),
  );
  const page = { returned, offset, next_offset: next };
  return {
    content: [
      {
        type: "text" as const,
        text: [header, pageLine(page), text].filter(Boolean).join("\n"),
      },
    ],
    details: { ...details, files, matches: returned, ...page },
    structuredContent: {
      action,
      status: "PASS",
      rows,
      page,
      ...(nearby.length ? { context: nearby } : {}),
    } satisfies InspectorResult,
  };
}

export async function inspectCode(
  cwd: string,
  q: CodeQuery,
  signal?: AbortSignal,
  onUpdate?: (p: Progress) => void,
) {
  validateInspectArgs("code", q);
  signal?.throwIfAborted();
  const { source = "vanilla", ...params } = q;
  const { file, build, dir } = inspectionInput(cwd, source);
  if (source === "modder") {
    if (!dir || !build || !existsSync(dir))
      return missing(q.action, source, true);
    return forkSource(dir, build, q);
  }
  if (!file || !existsSync(file)) return missing(q.action, source);
  const managedDir = dirname(file);
  // A dump rebuild replaces the whole cache directory. Keep old vanilla/
  // and tml/ siblings intact; the synthetic basename is only a cache key.
  const cacheKey = join(cwd, basename(cwd) + "-vanilla");
  const inspector = createCodeInspector({
    serialize,
    expandHome,
    runAsync: managedRunner(signal),
    requireManagedDir: () => ({ gameDir: dir ?? managedDir, managedDir }),
    ensureProbe: () => ensureProbe(cwd),
    invalidProbeFile: () => invalidProbeFile(cwd),
    loadConfig: () => loadConfig(cwd),
    gameName: () => "Terraria",
    sdk: () => {
      const ready = Boolean(runtimePath());
      return {
        found: ready,
        ready,
        version: ready ? "10" : null,
        required: 10,
      };
    },
  });
  const result = await inspector(params, { cwd: cacheKey }, onUpdate);
  signal?.throwIfAborted();
  if (
    result.structuredContent.status === "PASS" &&
    result.content[0].text.startsWith("SKIP:")
  )
    result.content[0].text = "PASS: The source cache is current.";
  return { ...result, details: { ...result.details, source, build } };
}
