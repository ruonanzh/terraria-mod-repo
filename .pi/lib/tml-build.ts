import { dotnetToolPathEnv, dotnetPath } from "./runtime.ts";
import assert from "node:assert/strict";
import {
  spawn,
  type ChildProcess,
  type SpawnOptions,
} from "node:child_process";
import { basename, join, resolve } from "node:path";
import {
  appendFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";

export function readTmod(artifact: string) {
  const b = readFileSync(artifact);
  assert.equal(b.toString("ascii", 0, 4), "TMOD");
  const end = 5 + b[4],
    start = end + 20 + 256 + 4;
  const version = b.toString("utf8", 5, end);
  assert.match(version, /^\d+(\.\d+){2,3}$/);
  assert.equal(b.readUInt32LE(start - 4), b.length - start);
  assert.ok(
    createHash("sha1")
      .update(b.subarray(start))
      .digest()
      .equals(b.subarray(end, end + 20)),
  );
  assert.ok(b[start] > 0 && b[start] < 128);
  return { name: b.toString("utf8", start + 1, start + 1 + b[start]), version };
}

type Monitor = (p: ChildProcess, signal: AbortSignal) => Promise<void> | void;
export async function managed(
  file: string,
  args: string[],
  options: SpawnOptions,
  ms: number,
  monitor?: Monitor,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const child = spawn(file, args, { ...options, windowsHide: true });
  const stop = new AbortController();
  let error: unknown;
  const closed = new Promise<void>((done) => {
    child.once("error", (e) => {
      error = e;
    });
    child.once("close", () => done());
  });
  const cancel = () => stop.abort(signal?.reason);
  signal?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(
    () =>
      stop.abort(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })),
    ms,
  );
  try {
    const aborted = new Promise<never>((_, reject) =>
      stop.signal.addEventListener("abort", () => reject(stop.signal.reason)),
    );
    await Promise.race([
      Promise.all([closed, monitor?.(child, stop.signal)]),
      aborted,
    ]);
    if (error) throw error;
    if (child.exitCode !== 0)
      throw new Error("exit " + (child.exitCode ?? child.signalCode));
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
    stop.abort();
    if (child.exitCode === null && child.signalCode === null)
      child.kill("SIGKILL");
    await closed;
  }
}

export function prepare(tmlDir: string, root: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  root = resolve(root);
  mkdirSync(root, { recursive: true });
  assert.ok(
    !lstatSync(root).isSymbolicLink() && !readdirSync(root).length,
    "Expected fresh build root",
  );
  const cwd = join(root, "loader"),
    save = join(root, "save"),
    mods = join(save, "Mods"),
    workshop = join(root, "workshop");
  for (const dir of [
    cwd,
    mods,
    workshop,
    ...["temp", "home", "vanilla", "local", "roaming"].map((x) =>
      join(root, x),
    ),
  ])
    mkdirSync(dir, { recursive: true });
  for (const entry of [
    "Libraries",
    "Content",
    "tModLoader.dll",
    "tModLoader.deps.json",
    "tModLoader.runtimeconfig.json",
    "tModLoader.runtimeconfig.dev.json",
    "tMLMod.targets",
  ]) {
    if (
      entry === "tModLoader.runtimeconfig.dev.json" &&
      !existsSync(join(tmlDir, entry))
    )
      continue;
    cpSync(join(tmlDir, entry), join(cwd, entry), {
      recursive: true,
      filter(path) {
        signal?.throwIfAborted();
        assert.ok(!lstatSync(path).isSymbolicLink(), "Loader link: " + path);
        return true;
      },
    });
  }
  const env: NodeJS.ProcessEnv = Object.fromEntries(
    Object.entries(process.env).filter(([key]) =>
      /^(PATH|SystemRoot|WINDIR|COMSPEC|PATHEXT|ProgramFiles|ProgramFiles\(x86\)|ProgramW6432|SystemDrive|LANG|LC_ALL|DOTNET_ROOT)$/i.test(
        key,
      ),
    ),
  );
  for (const key of ["HOME", "USERPROFILE", "DOTNET_CLI_HOME"])
    env[key] = join(root, "home");
  for (const key of ["TMP", "TEMP", "TMPDIR"]) env[key] = join(root, "temp");
  Object.assign(env, dotnetToolPathEnv, {
    APPDATA: join(root, "roaming"),
    LOCALAPPDATA: join(root, "local"),
    DOTNET_CLI_TELEMETRY_OPTOUT: "1",
    DOTNET_PROCESSOR_COUNT: "4",
  });
  if (process.platform === "darwin")
    env.DYLD_LIBRARY_PATH = join(cwd, "Libraries", "Native", "OSX");
  const log = join(root, "out.log");
  async function run(extra: string[], monitor?: Monitor) {
    const args = [
      "tModLoader.dll",
      "-server",
      "-savedirectory",
      join(root, "vanilla"),
      "-tmlsavedirectory",
      save,
      "-steamworkshopfolder",
      workshop,
      ...extra,
    ];
    let processHandle: ChildProcess | undefined;
    try {
      await managed(
        await dotnetPath(),
        args,
        { cwd, env },
        180000,
        (p, s) => {
          processHandle = p;
          p.stdout!.on("data", (data) => appendFileSync(log, data));
          p.stderr!.on("data", (data) =>
            appendFileSync(join(root, "err.log"), data),
          );
          return monitor?.(p, s);
        },
        signal,
      );
    } catch (error) {
      const detail = [log, join(root, "err.log")]
        .filter(existsSync)
        .map((f) => readFileSync(f, "utf8").slice(-2048))
        .join("\n");
      throw new Error(String(error) + " " + log + "\n" + detail, {
        cause: error,
      });
    } finally {
      writeFileSync(
        join(root, "status.json"),
        JSON.stringify({
          args,
          pid: processHandle?.pid,
          exit: processHandle?.exitCode,
          signal: processHandle?.signalCode,
        }),
      );
    }
  }
  return { root, cwd, save, mods, workshop, env, log, run };
}

export const isExcludedInput = (file: string) =>
  /^(?:\.preview|\.pi-mod\.json|\.git|bin|obj|compile_temp|workshop\.json)$|\.tmod$/i.test(
    file,
  );
export async function buildTml({
  tmlDir,
  sourceDir,
  root,
  signal,
}: {
  tmlDir: string;
  sourceDir: string;
  root: string;
  signal?: AbortSignal;
}) {
  const ctx = prepare(tmlDir, root, signal);
  const name = basename(resolve(sourceDir)),
    src = join(ctx.root, "src", name);
  assert.ok(name);
  function copy(dir: string, dst: string) {
    assert.ok(!lstatSync(dir).isSymbolicLink());
    mkdirSync(dst, { recursive: true });
    for (const f of readdirSync(dir, { withFileTypes: true })) {
      signal?.throwIfAborted();
      if (isExcludedInput(f.name)) continue;
      const path = join(dir, f.name);
      if (f.isDirectory()) copy(path, join(dst, f.name));
      else {
        assert.ok(f.isFile(), "Unexpected source entry: " + path);
        cpSync(path, join(dst, f.name));
      }
    }
  }
  copy(sourceDir, src);
  await ctx.run(["-build", src]);
  const artifact = join(ctx.mods, name + ".tmod");
  const meta = readTmod(artifact);
  assert.equal(meta.name, name);
  assert.deepEqual(
    JSON.parse(readFileSync(join(ctx.mods, "enabled.json"), "utf8")),
    [name],
  );
  return { artifact, version: meta.version, log: ctx.log };
}
