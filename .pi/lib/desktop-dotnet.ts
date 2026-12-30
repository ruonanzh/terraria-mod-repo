// Adapted from tmodloader-mod-repo. Resolve paths again after Desktop updates.
import { statSync } from "node:fs";
import { dirname, isAbsolute } from "node:path";

export class ToolchainError extends Error {}

export function unavailable(component: string) {
  return new ToolchainError(
    `FAIL: Pi Desktop cannot find ${component}.\nNEXT: Check the Pi Desktop installation and restart the app.`,
  );
}

function desktopFile(path: string | undefined, component: string) {
  if (
    path &&
    isAbsolute(path) &&
    statSync(path, { throwIfNoEntry: false })?.isFile()
  )
    return path;
  throw unavailable(component);
}

export const desktopDotnet = () =>
  desktopFile(process.env.PI_DESKTOP_DOTNET, ".NET runtime");
export const desktopCsc = () =>
  desktopFile(process.env.PI_DESKTOP_CSC, "Roslyn");

export function desktopEnv(dotnet: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    PATH: "",
    DOTNET_ROOT: dirname(dotnet),
    DOTNET_CLI_TELEMETRY_OPTOUT: "1",
  };
  for (const key of [
    "SystemRoot",
    "TEMP",
    "TMP",
    "TMPDIR",
    "HOME",
    "USERPROFILE",
    "LANG",
  ]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}
