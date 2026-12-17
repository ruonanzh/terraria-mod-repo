import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import {
  copyFileSync,
  readdirSync,
  lstatSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { saveRoot } from "../../.pi/lib/game-paths.ts";
import { tmpdir } from "node:os";
import { buildTml, prepare, readTmod } from "../../.pi/lib/tml-build.ts";

type Target = {
  name: string;
  artifact: string;
  artifactHash: string;
  version: string;
  tmlDir: string;
};
const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const sha = (path: string) =>
  createHash("sha256").update(readFileSync(path)).digest("hex");
function loaded(actual: string[], probe: string, name: string) {
  assert.deepEqual(
    [...actual].sort(),
    ["ModLoader", probe, ...(name ? [name] : [])].sort(),
  );
}

export function checkRecipe(
  r: any,
  {
    run,
    name,
    count,
  }: { run: string; name: string; count: number | unknown[] },
) {
  assert.ok(
    Array.isArray(count)
      ? count.length > 0
      : Number.isSafeInteger(count) && count > 0,
    "missing recipe assertion",
  );
  assert.equal(r.run, run);
  assert.equal(r.dedicated, true);
  loaded(r.loaded, "LabObserver", name);
  if (Array.isArray(count)) {
    assert.deepEqual(r.hits, name ? count : []);
    for (const hit of r.hits) assert.equal(hit.owner, name);
    return;
  }
  assert.equal(r.clay, 133);
  assert.equal(r.dirt, 2);
  if (!name) {
    assert.deepEqual(r.hits, []);
    assert.equal(r.vanillaClay, 0);
    return;
  }
  const hits = r.hits.filter((h: any) => h.product === r.clay);
  assert.equal(
    hits.length,
    1,
    hits.length ? "duplicate clay recipes" : "missing clay recipe",
  );
  assert.deepEqual(hits[0], {
    owner: name,
    active: true,
    product: r.clay,
    quantity: 1,
    ingredients: [{ type: r.dirt, count }],
    tiles: [],
    conditions: 0,
    groups: [],
  });
}

export function checkEvent(
  r: any,
  run: string,
  sequence: number,
  command: string,
  file: string,
  name: string,
) {
  assert.equal(r.run, run);
  assert.equal(r.sequence, sequence);
  assert.equal(r.command, command);
  assert.equal(r.file, file);
  assert.equal(r.world, "LabWorld");
  assert.equal(r.players, 0);
  assert.ok(r.server === true && r.mode === 2 && r.worldReady === true);
  for (const key of ["updates", "worldUpdates", "pumps", "time", "checkpoint"])
    assert.ok(Number.isFinite(r[key]));
  loaded(r.loaded, "LabTick", name);
}

async function freePort() {
  const socket = createServer();
  await new Promise<void>((done, fail) =>
    socket.once("error", fail).listen(0, "127.0.0.1", done),
  );
  const addr = socket.address();
  await new Promise<void>((done) => socket.close(() => done()));
  assert.ok(addr && typeof addr === "object");
  return addr.port;
}

export function listeners(pid: number, port: number) {
  if (process.platform === "win32") {
    return execFileSync("netstat.exe", ["-ano", "-p", "TCP"], {
      encoding: "ascii",
      windowsHide: true,
    })
      .split(/\r?\n/)
      .map((line) => line.trim().split(/\s+/))
      .filter(
        (row) =>
          row[0] === "TCP" &&
          row.at(-1) === String(pid) &&
          row[1].endsWith(":" + port),
      )
      .map((row) => row[1]);
  }
  return execFileSync(
    "/usr/sbin/lsof",
    // Keep the address and port numeric for the exact loopback check.
    ["-nP", "-a", "-p", String(pid), "-iTCP:" + port, "-sTCP:LISTEN", "-Fn"],
    { encoding: "utf8" },
  )
    .split("\n")
    .filter((x) => x.startsWith("n"))
    .map((x) => x.slice(1));
}

async function world(
  ctx: ReturnType<typeof prepare>,
  run: string,
  name: string,
  previous?: string,
) {
  const { root, save } = ctx;
  const worlds = join(save, "Worlds"),
    file = join(worlds, "LabWorld.wld");
  mkdirSync(worlds);
  if (previous)
    for (const suffix of ["wld", "twld"]) {
      const path = "LabWorld." + suffix;
      copyFileSync(join(previous, path), join(worlds, path));
      assert.equal(sha(join(previous, path)), sha(join(worlds, path)));
    }
  const port = await freePort(),
    cfg = join(root, "serverconfig.txt");
  writeFileSync(
    cfg,
    "upnp=0\nip=127.0.0.1\nport=" + port + "\npassword=" + randomUUID() + "\n",
  );
  const args = [
    "-modpath",
    ctx.mods,
    "-config",
    cfg,
    "-noupnp",
    "-ip",
    "127.0.0.1",
    "-port",
    String(port),
    "-world",
    file,
  ];
  if (!previous)
    args.push("-autocreate", "1", "-worldname", "LabWorld", "-seed", "4809852");
  try {
    await ctx.run(args, async (p, signal) => {
      let sequence = 0;
      const wait = (ms: number) => sleep(ms, null, { signal });
      async function command(op: string) {
        const stem = join(save, "cmd" + sequence);
        writeFileSync(stem + ".tmp", op);
        renameSync(stem + ".tmp", stem + ".txt");
        const output = join(save, "result" + sequence + ".json");
        const deadline = Date.now() + (sequence ? 8000 : 140000);
        while (!existsSync(output)) {
          assert.ok(
            p.exitCode === null &&
              p.signalCode === null &&
              Date.now() < deadline,
            "no receipt for " + op,
          );
          await wait(50);
        }
        const r = json(output);
        checkEvent(r, run, sequence++, op, file, name);
        return r;
      }
      const first = await command("observe");
      assert.equal(first.checkpoint, previous ? 1 : 0);
      await wait(650);
      const bound = listeners(p.pid!, port);
      writeFileSync(join(root, "listeners.json"), JSON.stringify(bound));
      assert.deepEqual(bound, ["127.0.0.1:" + port]);
      const idle = await command("observe");
      assert.ok(
        idle.pumps > first.pumps &&
          idle.updates === first.updates &&
          !idle.link,
      );
      const start = await command("start");
      await wait(1250);
      const live = await command("observe");
      assert.ok(
        start.link &&
          live.link &&
          live.updates - start.updates >= 10 &&
          live.worldUpdates - start.worldUpdates >= 10 &&
          live.time !== start.time,
      );
      const stop = await command("stop");
      await wait(450);
      const halt = await command("observe");
      await wait(700);
      const end = await command("observe");
      assert.ok(
        !stop.link &&
          !end.link &&
          halt.worldUpdates === end.worldUpdates &&
          end.pumps > halt.pumps,
      );
      const closing = await command("save-exit");
      assert.equal(closing.checkpoint, first.checkpoint + 1);
    });
  } finally {
    writeFileSync(cfg, "upnp=0\n");
  }
  assert.equal(readFileSync(join(save, "unloaded.txt"), "utf8"), run);
  assert.ok(existsSync(file) && existsSync(join(worlds, "LabWorld.twld")));
  return worlds;
}

function fingerprint(root: string) {
  const hash = createHash("sha256");
  function visit(path: string) {
    const info = lstatSync(path, { throwIfNoEntry: false });
    hash.update(JSON.stringify([path, info?.size, info?.mtimeMs]));
    if (info?.isDirectory())
      for (const file of readdirSync(path).sort()) visit(join(path, file));
    if (info?.isFile()) hash.update(sha(path));
  }
  visit(root);
  return hash.digest("hex");
}

export async function exercise(
  target: Target,
  mode: "recipe" | "world",
  count: number | unknown[],
  root: string,
) {
  const player = saveRoot();
  mkdirSync(root, { recursive: true });
  const before = fingerprint(player);
  writeFileSync(
    join(root, "protected.json"),
    JSON.stringify({ player, before }),
    { flag: "wx" },
  );
  try {
    // .NET expands Windows 8.3 aliases before reporting the save directory.
    await trial(target, mode, count, realpathSync.native(root));
  } finally {
    const after = fingerprint(player);
    writeFileSync(
      join(root, "protected-after.json"),
      JSON.stringify({ player, after }),
    );
    assert.equal(after, before, "Player data changed during test");
  }
}
async function trial(
  target: Target,
  mode: "recipe" | "world",
  count: number | unknown[],
  root: string,
) {
  const { name, artifact, artifactHash, tmlDir, version } = target;
  assert.ok(name && !["LabObserver", "LabTick", "ModLoader"].includes(name));
  assert.equal(sha(artifact), artifactHash);
  assert.deepEqual(readTmod(artifact), { name, version });
  const probe = mode === "recipe" ? "LabObserver" : "LabTick";
  const build = await buildTml({
    tmlDir,
    sourceDir: join(import.meta.dirname, probe),
    root: join(root, "probe"),
  });
  assert.equal(build.version, version);
  let previous: string | undefined;
  for (const phase of mode === "recipe"
    ? ["control", "recipe"]
    : ["fresh", "cold"]) {
    const run = randomUUID(),
      ctx = prepare(tmlDir, join(root, phase));
    const current = phase === "control" ? "" : name;
    Object.assign(ctx.env, {
      TERRA_PROBE_RUN: run,
      TERRA_PROBE_ROOT: ctx.save,
      TERRA_TARGET: current,
    });
    const packages: Record<string, string> = {};
    for (const path of [build.artifact, ...(current ? [artifact] : [])]) {
      const dest = join(ctx.mods, readTmod(path).name + ".tmod");
      copyFileSync(path, dest);
      const hash = sha(dest);
      assert.equal(hash, path === artifact ? artifactHash : sha(path));
      packages[readTmod(dest).name] = hash;
    }
    writeFileSync(
      join(ctx.root, "packages.json"),
      JSON.stringify({ run, packages }),
    );
    writeFileSync(
      join(ctx.mods, "enabled.json"),
      JSON.stringify(Object.keys(packages)),
    );
    if (mode === "recipe") {
      await ctx.run(["-modpath", ctx.mods, "-noupnp", "-ip", "127.0.0.1"]);
      const receipt = json(join(ctx.save, "observed.json"));
      assert.equal(receipt.save, ctx.save);
      assert.equal(receipt.mods, ctx.mods);
      checkRecipe(receipt, { run, name: current, count });
    } else previous = await world(ctx, run, name, previous);
    const log = readFileSync(
      join(ctx.cwd, "tModLoader-Logs", "server.log"),
      "utf8",
    );
    for (const match of [
      "+" + version + "|",
      "Saves Are Located At: " + ctx.save,
      "Workshop Folder Directory: " + ctx.workshop,
    ])
      assert.ok(log.includes(match), match);
    assert.equal(sha(artifact), artifactHash);
  }
}

if (import.meta.main) {
  const [dir, mode, count] = process.argv.slice(2);
  assert.ok(
    dir &&
      (mode === "world" ||
        mode === "recipes" ||
        (mode === "recipe" &&
          Number.isSafeInteger(Number(count)) &&
          Number(count) > 0)),
  );
  const { verified } = await import("../../.pi/lib/mod-artifacts.ts");
  const target = await verified(resolve(dir));
  assert.ok(target.ok && target.kind === "tml");
  const root = mkdtempSync(join(tmpdir(), "tml-"));
  console.log(root);
  const custom = mode === "recipes";
  const expected = custom
    ? json(join(resolve(dir), ".preview", "recipes.json"))
    : Number(count);
  if (custom)
    assert.ok(
      Array.isArray(expected) && expected.length > 0,
      "Provide a nonempty recipe list",
    );
  await exercise(target as Target, custom ? "recipe" : mode, expected, root);
  console.log("PASS", mode);
}
