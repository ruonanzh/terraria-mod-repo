import { cachedFileHash, invalidateFileHash } from "./file-hash.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const probeFiles = [
  "api-probe.dll", "api-probe.deps.json", "api-probe.runtimeconfig.json", "ICSharpCode.Decompiler.dll",
];

export function probeDll(cwd: string): string {
  return join(cwd, "tools/api-probe/api-probe.dll");
}

/** Match sync's LF-normalized text hashes even on Windows checkouts. */
export function invalidProbeFile(cwd: string): string | undefined {
  let file = join(cwd, "vendor/csharp-game-inspector/revision.json");
  try {
    const { files } = JSON.parse(readFileSync(file, "utf8"));
    for (const name of probeFiles) {
      const key = "tools/api-probe/" + name;
      file = join(cwd, key);
      const mode = name.endsWith(".dll") ? "binary" : "text";
      if (cachedFileHash(file, mode) !== files[key]) {
        invalidateFileHash(file, mode);
        return file;
      }
    }
  } catch {
    return file;
  }
}
