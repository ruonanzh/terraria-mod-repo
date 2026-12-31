import { basename, join, resolve } from "node:path";
import { Worker } from "node:worker_threads";

export function assetCacheDir(workspace: string) {
  return join(workspace, ".preview", "terraria-assets-v1");
}

export function assetCacheStem(
  key: string,
  aliases: string[] | undefined,
  hash: string,
) {
  // The first alias is the internal ID. Skip unresolved localization tokens.
  const english = aliases
    ?.slice(1)
    .find(
      (name) =>
        name && /[a-z]/i.test(name) && !/[{}\p{Script=Han}]/u.test(name),
    );
  const label = english?.replace(/[^a-z0-9]/gi, "");
  const file = basename(key).replace(/[ <>:"|?*\\\x00-\x1f]/g, "_");
  let stem = label ? file + "_" + label : file;
  // Leave space for the suffix and the longer .json extension.
  while (Buffer.byteLength(stem) > 240) stem = stem.slice(0, -1);
  return stem + "_" + hash.slice(0, 8);
}

export function isExtractedPng(file: string) {
  // Existing jobs can still refer to the original full-hash cache names.
  return /^(?:[a-f0-9]{64}|.+_[a-f0-9]{8})\.png$/.test(file);
}

// From STS2 6a9e411 character-atlas/chat.ts.
export function markdownPath(path: string): string {
  return path
    .split("/")
    .map((part) =>
      encodeURIComponent(part).replaceAll("(", "%28").replaceAll(")", "%29"),
    )
    .join("/");
}

export function previewMarkdown(path: string) {
  const target = markdownPath(path);
  return `![Texture comparison](${target})\n\n[Open texture comparison](${target})`;
}

// The extensions can be loaded separately in more than one workspace.
// Share a single worker slot in the host for asset parsing and rendering.
const workerSlot = Symbol.for("terraria.asset-worker-slot");
const host = globalThis as typeof globalThis & { [workerSlot]?: Promise<void> };

export async function runAssetWorker<T>(
  workerData: Record<string, unknown>,
  signal?: AbortSignal,
  entry?: URL,
): Promise<T> {
  signal?.throwIfAborted();
  const previous = host[workerSlot] ?? Promise.resolve();
  let release!: () => void;
  const finished = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => finished);
  host[workerSlot] = tail;
  let worker: Worker | undefined;
  let aborted: (() => void) | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      aborted = () => reject(signal?.reason ?? new Error("SEARCH_CANCELLED"));
      signal?.addEventListener("abort", aborted, { once: true });
      void previous.then(resolve);
    });
    signal?.throwIfAborted();
    signal?.removeEventListener("abort", aborted!);
    worker = new Worker(
      entry ??
        resolve(String(workerData.cwd), "tools/find-game-asset-worker.ts"),
      {
        workerData,
        resourceLimits: { maxOldGenerationSizeMb: 384 },
      },
    );
    return await new Promise<T>((accept, reject) => {
      aborted = () => reject(signal?.reason ?? new Error("SEARCH_CANCELLED"));
      signal?.addEventListener("abort", aborted, { once: true });
      worker!.once("message", accept);
      worker!.once("error", (error) =>
        reject(new Error("ASSET_SEARCH_FAILED: " + error.message)),
      );
      worker!.once("exit", (code) =>
        reject(
          new Error(
            "ASSET_SEARCH_FAILED: Worker exited before returning results (" +
              code +
              ").",
          ),
        ),
      );
    });
  } finally {
    if (aborted) signal?.removeEventListener("abort", aborted);
    try {
      if (worker) await worker.terminate();
    } finally {
      release();
      if (host[workerSlot] === tail)
        void tail.then(() => {
          if (host[workerSlot] === tail) delete host[workerSlot];
        });
    }
  }
}
