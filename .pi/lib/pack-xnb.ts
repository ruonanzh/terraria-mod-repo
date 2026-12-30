import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { desktopDotnet, desktopEnv } from "./desktop-dotnet.ts";
import { bundledReader } from "./desktop-helpers.ts";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../../", import.meta.url));

export function pythonPath() {
  const dotnet = process.env.PI_DESKTOP_DOTNET;
  const windows = process.platform === "win32";
  if (dotnet) {
    const python = join(
      dirname(dotnet),
      "..",
      "python",
      windows ? "python.exe" : "bin/python3",
    );
    if (existsSync(python)) return python;
  }
  return windows ? "python" : "python3";
}

export async function runReader(args: string[], signal?: AbortSignal) {
  const dotnet = desktopDotnet();
  const { stdout } = await run(dotnet, [bundledReader(root), ...args], {
    windowsHide: true,
    env: desktopEnv(dotnet),
    signal,
  });
  return stdout
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));
}

export async function runFont(args: string[], signal?: AbortSignal) {
  const { stdout } = await run(
    pythonPath(),
    ["-IB", join(root, "tools/font/font.py"), ...args],
    {
      windowsHide: true,
      signal,
    },
  );
  return JSON.parse(stdout);
}

// Most replacements are already plain. Only a compressed source needs a temporary copy.
export async function withPlainXnb<T>(
  path: string,
  use: (file: string) => Promise<T>,
  signal?: AbortSignal,
): Promise<T | { status: "invalid" | "unknown" }> {
  const file = await open(path, "r");
  const header = Buffer.alloc(10);
  try {
    const { bytesRead } = await file.read(header);
    if (
      bytesRead < 10 ||
      header.toString("ascii", 0, 3) !== "XNB" ||
      header.readUInt32LE(6) !== (await file.stat()).size
    )
      return { status: "invalid" };
  } finally {
    await file.close();
  }
  if (header[3] !== 119 || header[4] !== 5 || header[5] & ~0x81)
    return { status: "unknown" };
  if (!(header[5] & 0x80)) return use(path);
  const dir = await mkdtemp(join(tmpdir(), "terraria-xnb-"));
  try {
    const plain = join(dir, "asset.xnb");
    const [result] = await runReader(["--unpack", path, plain], signal);
    if (result.status !== "ok") return { status: "invalid" };
    return await use(plain);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function checkPackXnb(
  root: string,
  files: string[],
  signal?: AbortSignal,
) {
  const summary: string[] = [],
    warnings: string[] = [],
    notes: string[] = [];
  const sounds: string[] = [];
  function report(file: string, type: "Sound" | "Font", status: string) {
    const expected = type === "Sound" ? "SoundEffect" : "DynamicSpriteFont";
    if (status === "invalid") throw Error(file + ": Invalid XNB data.");
    if (status === "wrong")
      throw Error(file + ": Expected a " + expected + " XNB.");
    if (status === "ok") summary.push(type + ": " + file + " checked.");
    else notes.push(file + ": XNB format not verified.");
  }

  for (const file of files) {
    signal?.throwIfAborted();
    const sound = /^Content\/Sounds\//i.test(file);
    if (sound && /\.(wav|mp3|ogg)$/i.test(file))
      warnings.push(
        file + " is not a sound effect XNB. Terraria may ignore this file.",
      );
    if (!sound && /\.(ttf|otf)$/i.test(file))
      warnings.push(
        file +
          " is not a DynamicSpriteFont XNB. Terraria may ignore this file.",
      );
    if (!/\.xnb$/i.test(file)) continue;
    const full = join(root, file);
    const result = await withPlainXnb(
      full,
      async (path) => {
        if (!sound) return runFont(["check", path], signal);
        if (path !== full)
          return (await runReader(["--sound", "check", "", path], signal))[0];
        sounds.push(file);
      },
      signal,
    ).catch(() => {
      signal?.throwIfAborted();
      return { status: "unknown" };
    });
    if (result) report(file, sound ? "Sound" : "Font", result.status);
  }

  // Avoid starting a runtime for every variant in a large sound pack.
  for (let i = 0; i < sounds.length; i += 64) {
    const batch = sounds.slice(i, i + 64);
    const results = await runReader(
      ["--sound", "check", "", ...batch.map((f) => join(root, f))],
      signal,
    ).catch(() => {
      signal?.throwIfAborted();
      return [];
    });
    batch.forEach((file, j) => report(file, "Sound", results[j]?.status));
  }
  return { summary, warnings, notes };
}
