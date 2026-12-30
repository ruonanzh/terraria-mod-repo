import { execFile } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { promisify } from "node:util";
import { desktopDotnet, desktopEnv } from "./desktop-dotnet.ts";
import { bundledReader } from "./desktop-helpers.ts";
import { readPaths } from "./game-paths.ts";

async function trackIds(cwd: string, build?: string) {
  if (!build) return;
  const dir = join(cwd, "docs/game-data");
  try {
    const manifest = JSON.parse(
      await readFile(join(dir, "manifest.json"), "utf8"),
    );
    if (manifest.build !== build) return;
    const table = await readFile(join(dir, "music.tsv"), "utf8");
    const ids = table
      .trimEnd()
      .split(/\r?\n/)
      .slice(1)
      .map((line) => line.split("\t")[0]);
    if (ids.length) return new Set(ids);
  } catch {
    // A missing table cannot establish whether a track exists.
  }
}

type AudioResult = {
  status: "decoded" | "unknown" | "unavailable" | "invalid" | "opus";
  rate: number;
  channels: number;
};

export async function checkPackMusic(
  cwd: string,
  root: string,
  files: string[],
  signal?: AbortSignal,
) {
  const warnings: string[] = [],
    notes: string[] = [],
    summary: string[] = [];
  const tracks = new Map<string, string[]>();
  for (const file of files) {
    const id = /^Content\/Music\/Music_(\d+)\.[^/.]+$/i.exec(file)?.[1];
    if (!id) continue;
    if (!tracks.has(id)) tracks.set(id, []);
    tracks.get(id)!.push(file);
  }
  if (!tracks.size) return { warnings, notes, summary };
  const { gameBuild, gameAssembly } = readPaths(cwd);
  const known = await trackIds(cwd, gameBuild);
  const audio: string[] = [];
  for (const [id, group] of tracks) {
    if (known && !known.has(id))
      warnings.push(`${group[0]}: Unknown music track ${id} for this build.`);
    if (group.length > 1)
      warnings.push(
        `Multiple files replace Music_${id} in this pack: ${group.join(", ")}. The game may select a different file.`,
      );
    for (const file of group) {
      if (!/\.(ogg|wav|mp3)$/i.test(file)) {
        notes.push(`${file}: Audio format not verified.`);
        continue;
      }
      if (!(await stat(join(root, file))).size)
        throw Error(`${file}: The music file is empty.`);
      audio.push(file);
    }
  }
  if (!audio.length) return { warnings, notes, summary };

  signal?.throwIfAborted();
  let results: AudioResult[] = [];
  try {
    const dotnet = desktopDotnet();
    const { stdout } = await promisify(execFile)(
      dotnet,
      [bundledReader(cwd), "--music", gameAssembly ?? "", root, ...audio],
      { cwd, signal, env: desktopEnv(dotnet), windowsHide: true },
    );
    results = stdout
      .trim()
      .split(/\r?\n/)
      .map((line) => JSON.parse(line));
  } catch {
    signal?.throwIfAborted();
    // Music decoding is optional if the reader is unavailable.
  }

  let unavailable = false;
  for (const [i, file] of audio.entries()) {
    const result = results[i];
    if (result?.status === "decoded")
      summary.push(
        `Music: ${file} decoded, ${result.rate} Hz, ${result.channels} channels.`,
      );
    else if (result?.status === "opus")
      throw Error(`${file}: Terraria requires Vorbis audio in an OGG file.`);
    else if (result?.status === "invalid")
      throw Error(
        `${file}: Cannot decode this music file as ${extname(file).slice(1).toUpperCase()}.`,
      );
    else if (result?.status === "unknown")
      notes.push(`${file}: Audio format not verified.`);
    else unavailable = true;
  }
  if (unavailable)
    notes.push("Audio decoding was unavailable. Playback is unverified.");
  if (summary.length)
    notes.push(
      "Offline decoding does not verify playback or looping in Terraria.",
    );
  return { warnings, notes, summary };
}
