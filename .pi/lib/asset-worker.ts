import { join, resolve } from "node:path";
import { Worker } from "node:worker_threads";

export function assetCacheDir(workspace: string) {
  return join(workspace, ".preview", "terraria-assets-v1");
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
