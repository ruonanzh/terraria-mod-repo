import { createHash } from "node:crypto";
import { readFileSync, statSync, type BigIntStats } from "node:fs";
import { resolve } from "node:path";

type Mode = "binary" | "text";
const cache = new Map<string, { fingerprint: string; digest: string }>();
const limit = 256;

export function fileFingerprint(stats: BigIntStats): string | undefined {
  const { dev, ino, size, mtimeNs, ctimeNs } = stats;
  if (![dev, ino, size, mtimeNs, ctimeNs].every(n => typeof n === "bigint") ||
      dev <= 0n || ino <= 0n || size < 0n || !mtimeNs || !ctimeNs || !stats.isFile()) return;
  // Do not assume subsecond change detection on coarse filesystems.
  if (mtimeNs % 1_000_000_000n === 0n && ctimeNs % 1_000_000_000n === 0n) return;
  return [dev, ino, size, mtimeNs, ctimeNs].join(":");
}

export function hashBytes(bytes: Buffer, mode: Mode = "binary"): string {
  const data = mode === "binary" ? bytes : bytes.toString("utf8").replace(/\r\n/g, "\n");
  return createHash("sha256").update(data).digest("hex");
}

export function invalidateFileHash(path: string, mode: Mode = "binary"): void {
  cache.delete(mode + ":" + resolve(path));
}

export function cachedFileHash(path: string, mode: Mode = "binary"): string {
  const key = mode + ":" + resolve(path);
  try {
    const before = fileFingerprint(statSync(path, { bigint: true }));
    const hit = cache.get(key);
    if (hit && hit.fingerprint === before) return hit.digest;
    cache.delete(key);
    const digest = hashBytes(readFileSync(path), mode);
    if (before) {
      if (before !== fileFingerprint(statSync(path, { bigint: true }))) {
        throw new Error("File changed while hashing: " + path);
      }
      if (cache.size >= limit) cache.delete(cache.keys().next().value!);
      cache.set(key, { fingerprint: before, digest });
    }
    return digest;
  } catch (error) {
    cache.delete(key);
    throw error;
  }
}
