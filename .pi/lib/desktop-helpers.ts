// Adapted from tmodloader-mod-repo. Only verify files shipped by the workspace.
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { desktopCsc, unavailable, ToolchainError } from "./desktop-dotnet.ts";

// Git can check out runtimeconfig JSON with CRLF on Windows.
export function helperHash(file: string) {
  const bytes = file.endsWith(".json")
    ? readFileSync(file, "utf8").replaceAll("\r\n", "\n")
    : readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex");
}

function bundled(cwd: string, tool: string, label: string, files: string[]) {
  const dir = resolve(cwd, "tools", tool, "dist");
  try {
    const hashes = JSON.parse(readFileSync(join(dir, "sha256.json"), "utf8"));
    for (const file of files) {
      if (helperHash(join(dir, file)) !== hashes[file]) throw Error(file);
    }
  } catch {
    throw new ToolchainError(
      `FAIL: The bundled ${label} is missing or invalid.\nNEXT: Update the workspace and run check_runtime again.`,
    );
  }
  return join(dir, files[0]);
}

export const bundledReader = (cwd: string) =>
  bundled(cwd, "xnb-reader", "XNB Reader", [
    "reader.dll",
    "reader.runtimeconfig.json",
  ]);
export const bundledBuilder = (cwd: string) =>
  bundled(cwd, "modder-compiler", "TerrariaModder compiler", ["Build.dll"]);

// Use the compiler's own dependency manifest to resolve both Roslyn assemblies.
export function builderArgs(cwd: string) {
  const builder = bundledBuilder(cwd);
  const dir = dirname(desktopCsc());
  const files = [
    "csc.runtimeconfig.json",
    "csc.deps.json",
    "Microsoft.CodeAnalysis.dll",
    "Microsoft.CodeAnalysis.CSharp.dll",
  ].map((name) => join(dir, name));
  if (
    !files.every((file) => statSync(file, { throwIfNoEntry: false })?.isFile())
  )
    throw unavailable("Roslyn");
  return ["exec", "--runtimeconfig", files[0], "--depsfile", files[1], builder];
}
