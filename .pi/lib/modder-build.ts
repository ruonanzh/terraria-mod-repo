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
import { dotnetPath } from "./runtime.ts";
import type { modderEnvironment } from "./modder-runtime.ts";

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

export async function buildModder(
  env: ReturnType<typeof modderEnvironment>,
  root: string,
  list: string[],
  artifact: string,
  signal?: AbortSignal,
) {
  const work = mkdtempSync(join(tmpdir(), "terraria-build-"));
  try {
    for (const path of [
      "src/Core",
      "macOS/Compiler",
      "macOS/Host",
      "build-mac.sh",
    ]) {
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
    await promisify(execFile)(
      "/bin/bash",
      [
        join(work, "build-mac.sh"),
        "--app",
        env.app,
        "--harmony",
        env.harmony,
        "--mod",
        input,
      ],
      {
        cwd: env.cwd,
        signal,
        env: {
          ...process.env,
          PATH: dirname(await dotnetPath(env.cwd)) + ":" + process.env.PATH,
          DOTNET_ADD_GLOBAL_TOOLS_TO_PATH: "false",
        },
      },
    );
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
