import { execFile } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { dirname, join, basename } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import { desktopDotnet, desktopEnv } from "./desktop-dotnet.ts";
import { builderArgs } from "./desktop-helpers.ts";

export function manifest(root: string) {
  const data = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
  const fail = (field: string): never => {
    throw Error("Invalid manifest field: " + field);
  };
  for (const field of [
    "id",
    "name",
    "entry_dll",
    "author",
    "description",
    "version",
  ]) {
    if (typeof data?.[field] !== "string" || !data[field].trim()) fail(field);
  }
  // Intersection of Compiler/Program.cs and Core/Manifest/ManifestParser.cs.
  if (!/^[a-z0-9][a-z0-9-]*$/.test(data.id)) fail("id");
  if (data.name.length > 50) fail("name");
  if (!/^[\w.-]+\.dll$/i.test(data.entry_dll)) fail("entry_dll");
  if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(data.version))
    fail("version");
  for (const field of ["dependencies", "optional_dependencies"]) {
    const value = data[field];
    if (value === undefined) continue;
    if (
      !Array.isArray(value) ||
      value.some((id: unknown) => typeof id !== "string" || !id.trim())
    )
      fail(field);
  }
  if (data.dependencies?.length)
    throw Error("Required dependencies are unavailable in a single-mod run");
  return {
    name: data.id as string,
    version: data.version as string,
    entry: data.entry_dll as string,
  };
}

type BuildEnvironment = {
  cwd: string;
  sourceDir: string;
  app: string;
  harmony: string;
};

export async function runBuilder(
  { cwd, sourceDir, app, harmony }: BuildEnvironment,
  input?: string,
  signal?: AbortSignal,
) {
  const dotnet = desktopDotnet();
  const args = [
    ...builderArgs(cwd),
    sourceDir,
    "--app",
    app,
    "--harmony",
    harmony,
  ];
  if (input) args.push("--mod", input);
  await promisify(execFile)(dotnet, args, {
    cwd,
    signal,
    env: desktopEnv(dotnet),
  });
}

export async function buildModder(
  env: BuildEnvironment,
  root: string,
  list: string[],
  artifact: string,
  signal?: AbortSignal,
) {
  const work = mkdtempSync(join(tmpdir(), "terraria-build-"));
  try {
    for (const path of ["src/Core", "macOS/Host"]) {
      cpSync(join(env.sourceDir, path), join(work, path), {
        recursive: true,
        filter: (p) => !["bin", "obj"].includes(basename(p)),
      });
    }
    const input = join(work, "input");
    for (const f of list) {
      signal?.throwIfAborted();
      const path = join(input, f);
      mkdirSync(dirname(path), { recursive: true });
      copyFileSync(join(root, f), path);
    }
    await runBuilder({ ...env, sourceDir: work }, input, signal);
    signal?.throwIfAborted();
    const output = join(
      work,
      "build/mac/TerrariaModder/mods",
      basename(artifact),
    );
    cpSync(output, artifact, {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
