import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { copyFile, cp, mkdir, mkdtemp, readdir, realpath, rm, stat } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";

// Main.DedServ prompts for these choices in order. The menu uses one-based indices.
const sizes = { small: 1, medium: 2, large: 3 };
const modes = { classic: 1, expert: 2, master: 3, journey: 4 };
const evils = { random: 1, corruption: 2, crimson: 3 };
type Options = {
  size: keyof typeof sizes;
  difficulty: keyof typeof modes;
  evil: keyof typeof evils;
  seed: string;
  name: string;
};

export function serverInput(opts: Options, platform = process.platform) {
  const { name, seed } = opts;
  const choices = [sizes[opts.size], modes[opts.difficulty], evils[opts.evil]];
  if (
    !choices.every(Number.isInteger) ||
    !name.trim() ||
    name.length > 26 ||
    !seed.trim() ||
    /[\p{Cc}\p{Zl}\p{Zp}]/u.test(name + seed)
  )
    throw Error("ARGUMENT: Invalid Terraria world settings.");
  // A special seed can prompt for a base seed. Blank lines accept the defaults
  // and close the optional generation menu. Never select a world to host.
  const lines = ["n", ...choices, name, seed, "", ""];
  return Buffer.from(lines.join("\n") + "\n", platform === "win32" ? "utf16le" : "utf8");
}

async function copyServer(game: string, scratch: string) {
  const win = process.platform === "win32";
  const source = win ? game : join(game, "Terraria.app", "Contents");
  const runtime = join(scratch, "Contents");
  const executable = win ? "TerrariaServer.exe" : join("MacOS", "TerrariaServer.bin.osx");
  const binary = join(source, executable);
  if (!(await stat(binary).catch(() => undefined))?.isFile()) throw Error("SERVER_NOT_FOUND: " + binary);
  // Keep the dedicated runtime and its logs isolated. No client or Content directory.
  await cp(source, runtime, {
    recursive: true,
    mode: constants.COPYFILE_FICLONE,
    filter(file) {
      const part = relative(source, file);
      if (!part || part === executable) return true;
      return win
        ? /^(?:TerrariaServer\.exe\.config|[^\\/]+\.dll)$/i.test(part)
        : /^(?:MacOS|MacOS\/osx(?:\/.*)?|Resources|Resources\/(?:TerrariaServer\.exe|[^/]+\.dll(?:\.config)?|monoconfig|monomachineconfig))$/.test(
            part,
          );
    },
  });
  return { exe: join(runtime, executable), cwd: win ? runtime : join(runtime, "MacOS") };
}

async function runMenu(exe: string, cwd: string, home: string, save: string, input: Buffer, signal: AbortSignal) {
  const env: NodeJS.ProcessEnv = {
    HOME: home,
    USERPROFILE: home,
    CFFIXED_USER_HOME: home,
    TEMP: home,
    TMP: home,
    TMPDIR: home + sep,
    LANG: "en_US.UTF-8",
    TERM: "dumb",
    SDL_AUDIODRIVER: "dummy",
    SDL_VIDEODRIVER: "dummy",
    FNA_AUDIO_DISABLE_SOUND: "1",
  };
  if (process.platform === "win32") env.SystemRoot = process.env.SystemRoot;
  else env.DYLD_LIBRARY_PATH = join(cwd, "osx");
  signal.throwIfAborted();
  const child = spawn(exe, ["-savedirectory", save, "-ip", "127.0.0.1", "-noupnp", "-nogns", "-lang", "en-US"], {
    cwd,
    env,
    windowsHide: true,
    signal,
  });
  let sent = false,
    complete = false,
    tail = "",
    stderr = "";
  await new Promise<void>((resolve, reject) => {
    let failure: Error | undefined;
    child.on("error", (e) => {
      failure = e;
    });
    child.stdin.on("error", (e) => {
      if (complete) return;
      failure ??= e;
      child.kill();
    });
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      stderr = (stderr + chunk).slice(-1200);
    });
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      if (complete || failure) return;
      const output = tail + chunk;
      tail = output.slice(-1200);
      // Let Terraria parse copied seeds. A rejected seed would otherwise
      // consume a blank line as a request for a random world.
      const rejected = output.match(/^The seed entered is too long!/m);
      if (rejected) {
        failure = Error("ARGUMENT: " + rejected[0]);
        child.kill();
        return;
      }
      if (!/(^|\n)Choose World:/.test(output)) return;
      if (!sent) {
        sent = true;
        tail = "";
        child.stdin.write(input);
      } else {
        complete = true;
        child.kill();
      }
    });
    child.once("close", () => {
      if (signal.aborted) reject(signal.reason);
      else if (failure) reject(failure);
      else if (!complete) reject(Error("GENERATION_FAILED: " + (stderr || tail).trim()));
      else resolve();
    });
  });
}

export async function createGenerator(gameDir: string, projectRoot: string) {
  const root = await realpath(projectRoot);
  return async function generate(opts: Options, dir: string, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const input = serverInput(opts);
    const candidate = await realpath(dir);
    const rel = relative(root, candidate);
    if (!rel || rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel))
      throw Error("ARGUMENT: Candidate directory outside project.");
    if ((await readdir(candidate)).length) throw Error("ARGUMENT: Expected an empty candidate directory.");
    const scratch = await mkdtemp(join(candidate, ".native-"));
    try {
      const { exe, cwd } = await copyServer(gameDir, scratch);
      const home = join(scratch, "home"),
        save = join(scratch, "save");
      await mkdir(home);
      await mkdir(save);
      const deadline = AbortSignal.timeout(600000);
      await runMenu(exe, cwd, home, save, input, signal ? AbortSignal.any([signal, deadline]) : deadline);
      const worlds = join(save, "Worlds");
      const files = (await readdir(worlds)).filter((f) => /\.wld$/i.test(f));
      if (files.length !== 1) throw Error("GENERATION_FAILED: Expected one generated world.");
      signal?.throwIfAborted();
      await copyFile(join(worlds, files[0]), join(candidate, "world.wld"), constants.COPYFILE_EXCL);
    } finally {
      await rm(scratch, { recursive: true, force: true, maxRetries: 3 });
    }
  };
}
