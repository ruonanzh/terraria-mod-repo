import { portablePath } from "../../.pi/lib/art-tool-files.ts";
import { markdownPath } from "../../.pi/lib/asset-worker.ts";

export function worldEditorLink(workspace: string, manifest: string) {
  return (
    "[Open in World Editor](" +
    markdownPath(portablePath(workspace, manifest)) +
    ")"
  );
}
