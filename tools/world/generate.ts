import { randomInt, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { readPaths } from "../../.pi/lib/game-paths.ts";
import { project, requirePlain, sha } from "../../.pi/lib/mod-artifacts.ts";
import { worldEditorLink } from "./delivery.ts";
import { createGenerator } from "./native.ts";
import { renderMap } from "./view.ts";
import { survey } from "./survey.mjs";
import { loadWorld } from "./world.mjs";
import { publish, readProject } from "./view-cache.mjs";

const usage = `Usage:
  node tools/world/generate.ts your_mods/<project> [--size small|medium|large] [--difficulty classic|expert|master|journey] [--evil random|corruption|crimson] [--name <name>] [--seed <seed> | --count <number>]
  node tools/world/generate.ts your_mods/<project> --select <candidate-id>`;

const sizes = ["small", "medium", "large"] as const;
const modes = ["classic", "expert", "master", "journey"] as const;
const evils = ["random", "corruption", "crimson"] as const;
function option<T extends string>(value: string | undefined, choices: readonly T[]) {
  const result = choices.find((c) => c === (value ?? choices[0]));
  if (!result) throw Error("ARGUMENT: Expected " + choices.join(", "));
  return result;
}

async function directory(path: string) {
  if (!requirePlain(path)) await mkdir(path);
  if (!requirePlain(path)?.isDirectory()) throw Error("DIRECTORY: " + path);
  return path;
}

async function select(root: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw Error("ARGUMENT: Expected a candidate ID");
  const parent = await directory(join(root, "worlds"));
  const world = join(parent, id);
  const file = join(world, "project.world.json");
  if (requirePlain(world)) {
    await publish(await readProject(file));
    return file;
  }
  const base = join(root, ".preview"),
    candidates = join(base, "candidates"),
    candidate = join(candidates, id);
  if (
    ![base, candidates, candidate].every((p) => requirePlain(p)?.isDirectory()) ||
    !["snapshot.json", "world.wld"].every((f) => requirePlain(join(candidate, f))?.isFile())
  )
    throw Error("CANDIDATE_INCOMPLETE: " + id);
  const { name, seedText, width, height, difficulty, size, flags, gameVersion, gameBuild, requestedSeed } =
    JSON.parse(await readFile(join(candidate, "snapshot.json"), "utf8"));
  await mkdir(world);
  try {
    const original = { wld: "original/world.wld" },
      working = { wld: "working/world.wld" };
    await mkdir(join(world, "original"));
    await mkdir(join(world, "working"));
    const source = join(world, original.wld);
    await copyFile(join(candidate, "world.wld"), source, constants.COPYFILE_EXCL);
    await copyFile(source, join(world, working.wld), constants.COPYFILE_EXCL);
    const manifest = {
      version: 1,
      candidateId: id,
      name,
      seed: seedText,
      requestedSeed,
      width,
      height,
      difficulty,
      size,
      evil: flags.crimson ? "crimson" : "corruption",
      skyblock: flags.skyblock,
      gameVersion,
      gameBuild,
      original,
      working,
      hashes: { wld: sha(source) },
    };
    await writeFile(file, JSON.stringify(manifest));
    await publish(await readProject(file));
    return file;
  } catch (e) {
    await rm(world, { recursive: true, force: true });
    throw e;
  }
}

async function describe(dir: string, requestedSeed: string, paths: ReturnType<typeof readPaths>) {
  const world = await loadWorld(dir);
  const { raw, width, height, name, spawn, surface, rockLayer, chests } = world;
  const { gameMode, crimson, skyblockWorld } = raw.header;
  const { tileCounts, ...terrain } = survey(raw);
  const common = { width, height, spawn, worldSurfaceY: surface, rockLayerY: rockLayer };
  const snapshot = {
    ...common,
    name,
    seedText: world.seed,
    requestedSeed,
    gameVersion: paths.gameVersion,
    gameBuild: paths.gameBuild,
    worldVersion: raw.fileFormatHeader.version,
    size: width === 4200 ? "small" : width === 6400 ? "medium" : "large",
    mode: gameMode,
    difficulty: modes[gameMode],
    flags: { crimson, skyblock: skyblockWorld },
    tileCounts,
    chests,
  };
  const map = renderMap(raw);
  const { png, ...area } = renderMap(raw, { ...spawn, width: 600, height: 224 });
  await Promise.all([
    writeFile(join(dir, "snapshot.json"), JSON.stringify(snapshot)),
    writeFile(join(dir, "survey.json"), JSON.stringify({ ...common, ...terrain, spawnPreview: area })),
    writeFile(join(dir, "map.png"), map.png),
    writeFile(join(dir, "spawn.png"), png),
  ]);
}

type Services = { createGenerator?: typeof createGenerator; print?: (s: string) => void; signal?: AbortSignal };
export async function runWorldCommand(argv: string[], cwd = process.cwd(), services: Services = {}) {
  const { print = console.log, signal } = services;
  if (argv.length === 1 && argv[0] === "--help") return print(usage);
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      size: { type: "string" },
      difficulty: { type: "string" },
      evil: { type: "string" },
      name: { type: "string" },
      count: { type: "string" },
      seed: { type: "string" },
      select: { type: "string" },
    },
  });
  if (positionals.length !== 1) throw Error("ARGUMENT: Expected one project.\n" + usage);
  const root = project(cwd, positionals[0]);
  const workspace = dirname(dirname(root));
  if (values.select !== undefined) {
    if (Object.keys(values).length !== 1) throw Error("ARGUMENT: Use --select without generation options.");
    const file = await select(root, values.select);
    print("PASS: Selected world " + JSON.stringify({ candidateId: values.select, project: file }));
    print(worldEditorLink(workspace, file));
    return;
  }
  const count = Number(values.count ?? 1);
  if (!Number.isSafeInteger(count) || count < 1 || count > 2147483647 || (values.seed !== undefined && count > 1))
    throw Error("ARGUMENT: Use a positive candidate count or one explicit seed.");
  const settings = {
    size: option(values.size, sizes),
    difficulty: option(values.difficulty, modes),
    evil: option(values.evil, evils),
    name: values.name?.trim() ?? "World",
  };
  const paths = readPaths(workspace);
  if (!paths.gameDir) throw Error("GAME_DIRECTORY_NOT_FOUND: Terraria");
  const generate = await (services.createGenerator ?? createGenerator)(paths.gameDir, root);
  const parent = await directory(join(await directory(join(root, ".preview")), "candidates"));
  const seeds = new Set<string>();
  for (let i = 0; i < count; i++) {
    signal?.throwIfAborted();
    let seed = values.seed?.trim() ?? String(randomInt(1, 2 ** 31));
    while (seeds.has(seed)) seed = String(randomInt(1, 2 ** 31));
    seeds.add(seed);
    const id = randomUUID(),
      dir = join(parent, id),
      stage = await mkdtemp(join(parent, ".pending-"));
    try {
      await generate({ ...settings, seed }, stage, signal);
      await describe(stage, seed, paths);
      signal?.throwIfAborted();
      await rename(stage, dir);
      print(
        "PASS: World candidate " +
          JSON.stringify({
            id,
            seed,
            directory: dir,
            snapshot: join(dir, "snapshot.json"),
            survey: join(dir, "survey.json"),
            map: join(dir, "map.png"),
            spawn: join(dir, "spawn.png"),
          }),
      );
    } finally {
      await rm(stage, { recursive: true, force: true });
    }
  }
}

if (import.meta.main) {
  const controller = new AbortController();
  process.once("SIGINT", () => controller.abort());
  process.once("SIGTERM", () => controller.abort());
  try {
    await runWorldCommand(process.argv.slice(2), process.cwd(), { signal: controller.signal });
  } catch (error) {
    console.error(
      "FAIL: " +
        (error instanceof Error ? error.message : String(error)) +
        "\nNEXT: Check the reported error and retry.",
    );
    process.exitCode = 1;
  }
}
