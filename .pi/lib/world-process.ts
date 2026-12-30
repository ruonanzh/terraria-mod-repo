import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

// Each invocation gets a fresh ESM cache, including the world codec and renderer.
const entry = fileURLToPath(
  new URL("../../tools/world/extension.mjs", import.meta.url),
);
const execute = promisify(execFile);

export async function runWorldProcess(
  cwd: string,
  request:
    | { action: "view"; args: object }
    | { action: "apply" | "validate"; args: string }
    | { action: "install"; args: string; save: string },
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  try {
    const { stdout } = await execute(
      process.execPath,
      [entry, JSON.stringify(request)],
      {
        cwd,
        signal,
        windowsHide: true,
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
        // A 1600 x 1600 RGBA preview can exceed the default 1 MiB after Base64 encoding.
        maxBuffer: 16 * 1024 * 1024,
      },
    );
    return stdout;
  } catch (error) {
    signal?.throwIfAborted();
    const stderr = (error as { stderr?: string }).stderr?.trim();
    if (stderr) throw new Error(stderr, { cause: error });
    throw error;
  }
}
