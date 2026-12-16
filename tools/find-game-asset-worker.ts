import { parentPort, workerData } from "node:worker_threads";
import { createHash, randomUUID } from "node:crypto";
import { basename, join } from "node:path";
import { tmpdir } from "node:os";
import {
  readFileSync,
  writeFileSync,
  openSync,
  closeSync,
  renameSync,
  rmSync,
  mkdirSync,
  readdirSync,
  lstatSync,
} from "node:fs";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { readPaths, vanillaContentDir } from "../.pi/lib/game-paths.ts";
import { dotnetToolPathEnv, dotnetPath } from "../.pi/lib/runtime.ts";
import { catalog, reader } from "../.pi/lib/asset-table.ts";
import { decodePng, encodePng, readPngSize } from "../.pi/lib/art-png.ts";
import { sheet, straightAlpha } from "./asset-image.ts";

const hash = (data: string | Buffer) =>
  createHash("sha256").update(data).digest("hex");
const json = (file: string) =>
  JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const dir = (path: string) =>
  lstatSync(path, { throwIfNoEntry: false })?.isDirectory();
const { cwd, params: p } = workerData;
const { gameAssembly, gameDir, gameBuild, workshopDir } = readPaths(cwd);
type Row = {
  source: string;
  version: unknown;
  key: string;
  path: string;
  id: number;
};
const rows: Row[] = [];
function scan(root: string, source: string, version: unknown) {
  function walk(key: string) {
    const path = join(root, key);
    if (!dir(path)) return;
    for (const file of readdirSync(path, { withFileTypes: true })) {
      const name = key + "/" + file.name;
      if (file.isDirectory()) walk(name);
      else if (
        file.isFile() &&
        (source === "vanilla" ? /\.xnb$/i : /\.png$/i).test(name)
      ) {
        const id = parseInt(hash(source + "/" + name).slice(0, 12), 16);
        rows.push({
          id,
          key: name.slice(0, -4),
          path: join(path, file.name),
          source,
          version,
        });
      }
    }
  }
  if (dir(root)) walk("Images");
}
async function run() {
  const content =
    gameDir && gameAssembly && vanillaContentDir(gameDir, gameAssembly);
  if (!content || !gameAssembly || !dir(content) || !dir(join(content, "Images")))
    return {
      status: "FAIL",
      reason: "Game images unavailable.",
      next: "Follow the setup-workspace skill to check the Terraria installation.",
    };
  const { aliases, dimensions } = await catalog(cwd, gameAssembly);
  const lower = new Map(
    [...dimensions.keys()].map((k) => [k.toLowerCase(), k]),
  );
  scan(content, "vanilla", gameBuild);
  if (workshopDir && basename(workshopDir) === "105600" && dir(workshopDir)) {
    for (const source of readdirSync(workshopDir)) {
      if (!/^\d{1,20}$/.test(source)) continue;
      const root = join(workshopDir, source);
      if (!dir(root)) continue;
      try {
        if (json(join(root, "workshop.json")).ContentType !== "ResourcePack")
          continue;
        scan(
          join(root, "Content"),
          source,
          json(join(root, "pack.json")).Version,
        );
      } catch {
        continue;
      }
    }
  }
  if (new Set(rows.map((r) => r.id)).size !== rows.length)
    throw Error("Candidate collision. Check duplicate sources.");
  const selected = rows.filter((r) => !p.source || r.source === p.source);
  function describe(r: Row) {
    const tableKey = dimensions.has(r.key)
      ? r.key
      : lower.get(r.key.toLowerCase());
    const expected = tableKey ? dimensions.get(tableKey) : undefined;
    let size = r.source === "vanilla" ? expected : undefined;
    if (r.source !== "vanilla")
      try {
        size = readPngSize(readFileSync(r.path));
      } catch {}
    return {
      ...r,
      gameBuild,
      size,
      tableKey,
      expected,
      caseMismatch: !!tableKey && tableKey !== r.key,
    };
  }
  const byId = (id: number) => selected.find((r) => r.id === id);
  const byKey = (key: string) => selected.find((r) => r.key === key);
  if (p.action === "search") {
    const q = String(p.query || p.type || "")
      .trim()
      .toLowerCase();
    const matches = selected.filter(
      ({ key }) =>
        (!p.type ||
          basename(key).split("_")[0].toLowerCase() === p.type.toLowerCase()) &&
        (/^\d+$/.test(q)
          ? key.endsWith("_" + q)
          : key.toLowerCase().includes(q) ||
            aliases[key]?.some((n) => n?.toLowerCase().includes(q))),
    );
    const rank = (r: Row) =>
      r.key === "Images/Item_" + q
        ? -1
        : [r.key, basename(r.key), ...(aliases[r.key] ?? [])].some(
              (s) => s?.toLowerCase() === q,
            )
          ? 0
          : 1;
    matches.sort((a, b) => rank(a) - rank(b) || a.key.localeCompare(b.key));
    const page = p.page ?? 1,
      limit = p.pageSize ?? 10;
    return {
      status: "PASS",
      gameBuild,
      total: matches.length,
      page,
      items: matches.slice((page - 1) * limit, page * limit).map(describe),
      message: matches.length
        ? undefined
        : "No file found in this build and source selection.",
    };
  }
  const batch = p.action === "batch";
  const preview = p.action === "preview";
  const targets: (Row | undefined)[] = batch
    ? p.keys
      ? p.keys.map(byKey)
      : selected.filter(
          (r) =>
            basename(r.key).split("_")[0].toLowerCase() ===
            p.type.toLowerCase(),
        )
    : preview
      ? p.ids.map(byId)
      : [p.id ? byId(p.id) : byKey(p.key)];
  const cache = join(tmpdir(), "terraria-assets-v1");
  mkdirSync(cache, { recursive: true });
  const engine = spawn(await dotnetPath(), [await reader(cwd)], {
    windowsHide: true,
    env: { ...process.env, ...dotnetToolPathEnv },
    stdio: ["pipe", "pipe", "ignore"],
  });
  const lines = createInterface({ input: engine.stdout })[
    Symbol.asyncIterator
  ]();
  engine.stdin.on("error", () => {});
  engine.on("error", () => engine.stdout.destroy());
  async function extract(r: Row) {
    const bytes = readFileSync(r.path),
      digest = hash(bytes);
    const base = join(
      cache,
      hash(JSON.stringify([gameBuild, r.source, r.version, r.key, digest])),
    );
    const png = base + ".png";
    try {
      const metadata = json(base + ".json");
      if (hash(readFileSync(png)) === metadata.sha256)
        return { ...describe(r), ...metadata, png, cacheHit: true };
    } catch {}
    let image: Buffer = bytes,
      lost = 0;
    if (r.source === "vanilla") {
      if (/[\r\n]/.test(r.path)) throw Error("Invalid path");
      engine.stdin.write(r.path + "\n");
      const line = await lines.next();
      if (line.done) throw Error("Texture reader stopped.");
      const data = JSON.parse(line.value);
      if (data.error) throw Error(data.error);
      if (data.sha256 !== digest) throw Error("Source changed. Retry.");
      const rgba = Buffer.from(data.rgba, "base64");
      lost = straightAlpha(rgba);
      image = encodePng({ ...data, rgba });
    } else decodePng(bytes);
    const metadata = {
      size: readPngSize(image),
      sha256: hash(image),
      sourceSha256: digest,
      lost,
      warning: lost ? "Colors cannot be fully restored." : undefined,
    };
    writeFileSync(png, image);
    writeFileSync(base + ".json", JSON.stringify(metadata));
    return { ...describe(r), ...metadata, png, cacheHit: false };
  }
  const items = [];
  let missing = 0,
    failed = 0;
  try {
    for (const [i, r] of targets.entries()) {
      if (!r) {
        missing++;
        items.push({ missing: p.keys?.[i] ?? p.ids?.[i] ?? p.key ?? p.id });
        continue;
      }
      try {
        items.push(await extract(r));
      } catch (e) {
        failed++;
        items.push({ ...r, error: (e as Error).message });
      }
    }
  } finally {
    engine.stdin.end();
  }
  const success = items.length - missing - failed;
  const status = !success
    ? "FAIL"
    : missing + failed
      ? "PARTIAL"
      : items.some((x) => x.warning)
        ? "WARN"
        : "PASS";
  const result = {
    status,
    success,
    missing,
    failed,
    next:
      !success || failed + missing
        ? "Check the requested assets and their source files. Then repeat the failed operation."
        : undefined,
  };
  if (batch) {
    const manifest = join(cache, randomUUID() + ".json");
    writeFileSync(
      manifest,
      JSON.stringify(
        { ...result, source: p.source, gameBuild, items },
        null,
        2,
      ),
    );
    return {
      ...result,
      manifest,
      warnings: items.filter((x) => x.warning).length,
    };
  }
  if (preview && success) {
    const { scales, bytes } = sheet(items.filter((x) => x.png));
    // Only the comparison sheet needs to be readable from the chat workspace.
    let output = cwd;
    for (const part of [".preview", "terraria-assets-v1"]) {
      output = join(output, part);
      mkdirSync(output, { recursive: true });
      if (!dir(output)) throw Error("LINK: " + output);
    }
    const path = join(output, "preview-" + hash(bytes) + ".png");
    const staging = join(output, randomUUID() + ".tmp");
    const fd = openSync(staging, "wx");
    try {
      try {
        writeFileSync(fd, bytes);
      } finally {
        closeSync(fd);
      }
      renameSync(staging, path);
    } catch (error) {
      rmSync(staging, { force: true });
      throw error;
    }
    return {
      ...result,
      items,
      preview: path,
      scales,
      legend: "V vanilla, W workshop",
    };
  }
  return { ...result, items };
}
run()
  .then((data) => parentPort!.postMessage(data))
  .catch((e) => {
    throw e;
  });
