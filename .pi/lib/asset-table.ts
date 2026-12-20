import { dotnetToolPathEnv, dotnetPath } from "./runtime.ts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { existsSync, statSync, readdirSync } from "node:fs";
import { readPaths } from "./game-paths.ts";

const run = promisify(execFile);
export async function reader(cwd: string, dotnet?: string) {
  const dir = join(cwd, "tools", "xnb-reader"),
    dll = join(dir, "bin/Release/net8.0/reader.dll");
  if (
    !existsSync(dll) ||
    readdirSync(dir).some(
      (name) =>
        /\.(cs|csproj)$/.test(name) &&
        statSync(join(dir, name)).mtimeMs > statSync(dll).mtimeMs,
    )
  )
    await run(
      dotnet ?? (await dotnetPath(cwd)),
      ["build", join(dir, "reader.csproj"), "-c", "Release", "-p:NuGetAudit=false"],
      {
        cwd,
        windowsHide: true,
        timeout: 120000,
        env: { ...process.env, ...dotnetToolPathEnv },
      },
    );
  return dll;
}
export async function catalog(cwd: string, assembly: string) {
  const dotnet = await dotnetPath(cwd);
  const { stdout } = await run(
    dotnet,
    [await reader(cwd, dotnet), assembly],
    {
      windowsHide: true,
      env: { ...process.env, ...dotnetToolPathEnv },
      maxBuffer: 16 * 1024 * 1024,
      timeout: 30000,
    },
  );
  const { table, aliases } = JSON.parse(stdout) as {
    table: string;
    aliases: Record<string, string[]>;
  };
  const dimensions = new Map<string, { width: number; height: number }>();
  for (const row of table.trim().split(/\r?\n/).slice(1)) {
    const [key, w, h] = row.split("\t");
    if (!key || !(+w > 0 && +h > 0))
      throw Error("INVALID_DIMENSIONS: Verify game files.");
    dimensions.set(key.replaceAll("\\", "/"), { width: +w, height: +h });
  }
  if (!dimensions.size) throw Error("EMPTY_DIMENSIONS: Verify game files.");
  return { dimensions, aliases };
}
export async function readDimensions(cwd: string) {
  const { gameAssembly } = readPaths(cwd);
  if (!gameAssembly) throw Error("MISSING_GAME: Configure the game path.");
  return (await catalog(cwd, gameAssembly)).dimensions;
}
