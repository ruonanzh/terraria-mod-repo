// Maintainers only. Adapted from tmodloader-mod-repo.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { helperHash } from "../.pi/lib/desktop-helpers.ts";
import { desktopCsc } from "../.pi/lib/desktop-dotnet.ts";
import { commit } from "../.pi/lib/modder-runtime.ts";

const root = resolve(import.meta.dirname, "..");
const fork = resolve(process.argv[2] ?? join(root, "../terraria-modder"));
const compiler = join(root, "tools/modder-compiler");
const roslyn = dirname(desktopCsc());
mkdirSync(join(compiler, "obj"), { recursive: true });
writeFileSync(
  join(compiler, "obj/Program.cs"),
  execFileSync("git", [
    "-C",
    fork,
    "show",
    commit + ":macOS/Compiler/Program.cs",
  ]),
);
for (const [tool, name, files] of [
  ["xnb-reader", "reader", ["reader.dll", "reader.runtimeconfig.json"]],
  ["modder-compiler", "Build", ["Build.dll"]],
]) {
  const dir = join(root, "tools", tool);
  const out = join(dir, "bin", "helpers");
  execFileSync(
    "dotnet",
    [
      "build",
      name + ".csproj",
      "-c",
      "Release",
      "-o",
      out,
      "-p:NuGetAudit=false",
      "-p:DebugType=None",
      "-p:RoslynPath=" + roslyn,
    ],
    { cwd: dir, stdio: "inherit" },
  );
  const dest = join(dir, "dist");
  mkdirSync(dest, { recursive: true });
  const hashes = {};
  for (const file of files) {
    copyFileSync(join(out, file), join(dest, file));
    hashes[file] = helperHash(join(dest, file));
  }
  writeFileSync(
    join(dest, "sha256.json"),
    JSON.stringify(hashes, null, 2) + "\n",
  );
}
