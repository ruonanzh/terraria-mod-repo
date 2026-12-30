import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  closeSync,
  lstatSync,
  openSync,
  readFileSync,
  readdirSync,
} from "node:fs";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";

type Target = { id: string; version: string; name: string };

function plain(path: string) {
  const s = lstatSync(path, { throwIfNoEntry: false });
  if (s?.isSymbolicLink()) throw Error("INVALID_LAB: " + path);
  return s;
}
function alive(pid: number) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}
function roots(home: string) {
  const base = join(home, ".gamer-agent-pi"),
    root = join(base, "terraria-modder"),
    runs = join(root, "runs"),
    data = join(root, "player");
  for (const path of [base, root, runs]) plain(path);
  return { runs, data };
}
export function labPaths(home = homedir()) {
  const paths = roots(home),
    { data } = paths;
  checkLab(data);
  return paths;
}
// Recursive readdir can follow a link before the caller can reject it.
function hasLink(dir: string): boolean {
  return readdirSync(dir, { withFileTypes: true }).some(
    (entry) =>
      entry.isSymbolicLink() ||
      (entry.isDirectory() && hasLink(join(dir, entry.name))),
  );
}
export function checkLab(data: string) {
  const state = join(data, ".mintlab"),
    marker = join(state, "version"),
    lock = join(state, "running");
  if (plain(data) && readdirSync(data).length) {
    plain(state);
    if (!plain(marker)?.isFile() || readFileSync(marker, "utf8").trim() !== "1")
      throw Error("INVALID_LAB: " + data);
    if (plain(lock) && alive(Number(readFileSync(lock, "utf8").trim())))
      throw Error("LAB_BUSY: " + data);
    if (hasLink(data)) throw Error("INVALID_LAB: " + data);
  }
}

function observed(host: string) {
  return host.split(/\r?\n/).filter((line) => line.startsWith("MINT_MOD "));
}
export function matchesLoad(mods: Target[], host: string, core: string) {
  const targets = mods
    .map((m) => `MINT_MOD ${m.id} ${m.version} Loaded`)
    .sort();
  const lines = core.split(/\r?\n/);
  return (
    host.split(/\r?\n/).includes("MINT_END") &&
    JSON.stringify(observed(host).sort()) === JSON.stringify(targets) &&
    mods.every((m) =>
      lines.some((line) => line.endsWith(`Loaded: ${m.name} v${m.version}`)),
    ) &&
    core.includes(
      `=== Loaded ${mods.length} mod(s), 0 dependency error(s), 0 load error(s) ===`,
    )
  );
}

export async function launch(
  cwd: string,
  projects: string[],
  source: "validated" | "installed",
  reuseRunId?: string,
) {
  if (process.platform !== "darwin" || process.arch !== "arm64")
    throw Error("UNSUPPORTED_PLATFORM: " + process.platform);
  const { modderEnvironment } = await import("./modder-runtime.ts");
  const { verified, treeHash } = await import("./mod-artifacts.ts");
  const verify =
    source === "installed"
      ? (await import("./mod-installation.ts")).verifiedInstallation
      : verified;
  const env = modderEnvironment(cwd);
  const selected = await Promise.all(projects.map((p) => verify(p)));
  const { runs } = roots(homedir()),
    id = randomUUID(),
    dir = join(runs, id),
    build = join(dir, "build"),
    data = join(runs, reuseRunId ?? id, "data"),
    tm = join(build, "TerrariaModder"),
    core = join(tm, "core");
  if (reuseRunId !== undefined) {
    const prior = await report(reuseRunId);
    if (prior.process === "running") throw Error("LAB_BUSY: " + data);
    if (!plain(data)?.isDirectory()) throw Error("INVALID_LAB: " + data);
    checkLab(data);
  }
  const mods: Target[] = [];
  await mkdir(runs, { recursive: true, mode: 0o700 });
  await mkdir(dir, { mode: 0o700 });
  await mkdir(join(build, "logs"), { recursive: true });
  await mkdir(join(tm, "mods"), { recursive: true });
  for (const item of selected) {
    if (item.kind !== "modder" || !/^[-a-z0-9]+$/.test(item.name))
      throw Error("WRONG_ARTIFACT: " + item.name);
    if (mods.some((m) => m.id === item.name))
      throw Error("INVALID_SET: " + item.name);
    const dest = join(tm, "mods", item.name);
    await cp(item.artifact, dest, { recursive: true });
    if (treeHash(dest) !== item.artifactHash)
      throw Error("ARTIFACT_CHANGED: " + item.name);
    const manifest = JSON.parse(
      await readFile(join(dest, "manifest.json"), "utf8"),
    );
    mods.push({
      id: item.name,
      version: manifest.version,
      name: manifest.name,
    });
  }
  const base = join(env.sourceDir, "build", "mac");
  await cp(join(base, "MintLab.exe"), join(build, "MintLab.exe"));
  await cp(join(base, "TerrariaModder", "core"), core, { recursive: true });
  for (const file of ["enabled-mods.client.json", "enabled-mods.json"])
    await writeFile(join(core, file), JSON.stringify(mods.map((m) => m.id)));
  const fd = openSync(join(dir, "launcher.log"), "wx");
  try {
    const child = spawn(
      "/bin/bash",
      [
        join(env.sourceDir, "run-mac.sh"),
        "--app",
        env.app,
        "--data",
        data,
        "--build-dir",
        build,
        "--mode",
        "test",
      ],
      {
        detached: true,
        stdio: ["ignore", fd, fd],
        env: { HOME: homedir(), PATH: "/usr/bin:/bin:/usr/sbin:/sbin" },
      },
    );
    await once(child, "spawn");
    child.unref();
    await writeFile(
      join(dir, "run.json"),
      JSON.stringify({ mods, pid: child.pid, source, commit: env.commit }),
    );
  } finally {
    closeSync(fd);
  }
  return report(id);
}

export async function report(id: string) {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw Error("UNKNOWN_RUN: " + id);
  const dir = join(roots(homedir()).runs, id),
    build = join(dir, "build"),
    record = join(dir, "run.json");
  plain(dir);
  const logs = join(plain(build) ? build : dir, "logs");
  plain(logs);
  if (!plain(record)?.isFile()) throw Error("UNKNOWN_RUN: " + id);
  const { mods, pid }: { mods: Target[]; pid: number } = JSON.parse(
    await readFile(record, "utf8"),
  );
  const read = async (path: string) =>
    plain(path)?.isFile() ? readFile(path, "utf8") : "";
  const file = readdirSync(logs).find((n) => /^host\.\w+$/.test(n));
  const host = file ? await read(join(logs, file)) : "",
    core = await read(join(logs, "terrariamodder.log"));
  return {
    id,
    mods,
    process: alive(pid) ? "running" : "exited",
    observed: observed(host),
    complete: host.includes("MINT_END"),
    loaded: matchesLoad(mods, host, core),
    logs: [
      await read(join(dir, "launcher.log")),
      host.slice(-10000),
      core.slice(-20000),
    ].join("\n"),
  };
}
