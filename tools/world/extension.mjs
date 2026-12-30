import { readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { requirePlain, sha } from "../../.pi/lib/mod-artifacts.ts";
import { worldPaths } from "./paths.ts";
import { createDraft } from "./viewer/draft.mjs";
import { open, save } from "./edit.mjs";

function ids(table) {
  const data = readFileSync(new URL("../../docs/game-data/" + table + ".tsv", import.meta.url), "utf8");
  return new Set(
    data
      .trimEnd()
      .split(/\r?\n/)
      .slice(1)
      .map((row) => Number(row.split("\t", 1)[0])),
  );
}

// The host supplies a bound manifest and a change ID, never an arbitrary script.
async function apply(args) {
  const match = /^(your_mods\/[^/\\]+\/worlds\/[^/\\]+\/project\.world\.json) ([a-zA-Z0-9_-]{1,128})$/.exec(args);
  if (!match) throw Error("Invalid world edit command");
  const [, path, changeId] = match;
  const { file, world } = worldPaths(path, process.cwd());
  const changes = join(world, "changes-" + changeId + ".json");
  if (!requirePlain(changes)?.isFile()) {
    if (JSON.parse(readFileSync(file, "utf8")).lastEditorChangeId === changeId) return;
    throw Error("Missing editor changes");
  }
  const request = JSON.parse(readFileSync(changes, "utf8"));
  if (
    request.version !== 1 ||
    request.changeId !== changeId ||
    !Array.isArray(request.operations) ||
    !request.operations.length
  )
    throw Error("Invalid editor changes");
  if (sha(file).slice(0, 32) !== request.baseRevision) throw Error("World revision changed");
  const selected = await open(file);
  const draft = createDraft(selected.wld.worldTiles.tiles, { tiles: ids("tiles"), walls: ids("walls") });
  draft("begin");
  for (const operation of request.operations) draft("paint", operation);
  await save(selected, request);
  unlinkSync(changes);
}

try {
  const request = JSON.parse(process.argv[2]);
  if (request.action === "apply") await apply(request.args);
  else if (request.action === "validate" || request.action === "install") {
    const { file } = worldPaths(request.args, process.cwd());
    const { readValidatedWorld } = await import("./validate.mjs");
    const { world, report } = await readValidatedWorld(file);
    if (request.action === "install") {
      const { installWorld } = await import("./install.mjs");
      try {
        Object.assign(report, await installWorld(world, request.save));
      } catch (error) {
        report.installError = error.message;
      }
    }
    // Keep large surveys out of chat and the editor transport.
    const total = report.warnings.length;
    process.stdout.write(JSON.stringify({ ...report, total, warnings: report.warnings.slice(0, 30) }));
  }
  else if (request.action === "view") {
    const { worldPreview } = await import("./view.ts");
    const { png, ...metadata } = await worldPreview(process.cwd(), request.args);
    process.stdout.write(JSON.stringify({ ...metadata, png: png.toString("base64") }));
  } else throw Error("Invalid world action");
} catch (error) {
  process.stderr.write(error.message);
  process.exitCode = 1;
}
