import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import register from "../.pi/extensions/world-edit.ts";
import { fixtureWorld } from "./fixtures/world.mjs";
import { open, save } from "../tools/world/edit.mjs";

const hash = (b) => createHash("sha256").update(b).digest("hex");
test("Pi applies a selection to the working file, publishes the new map and refuses stale editor data", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "world editor-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const path = "your_mods/sample/worlds/first/project.world.json",
    file = join(cwd, path),
    dir = join(file, "..");
  mkdirSync(join(dir, "working"), { recursive: true });
  const target = join(dir, "working/world.wld");
  writeFileSync(target, fixtureWorld());
  writeFileSync(file, JSON.stringify({ version: 1, working: { wld: "working/world.wld" } }));
  let command;
  register({
    registerCommand(name, config) {
      assert.equal(name, "apply-world-edit");
      command = config.handler;
    },
  });
  const rev = () => hash(readFileSync(file)).slice(0, 32),
    original = rev();
  const apply = (id) => command(path + " " + id, { cwd });
  function stage(changeId, baseRevision, ops) {
    const pending = join(dir, "changes-" + changeId + ".json");
    const operations = ops.map((entry) => ({ x: 3, y: 4, width: 2, height: 1, ...entry }));
    writeFileSync(pending, JSON.stringify({ version: 1, changeId, baseRevision, operations }));
    return pending;
  }
  const p = stage("a1", original, [
    { layer: "tile", id: 0 },
    { layer: "wall", id: 1 },
    { layer: "liquid", id: 1, amount: 128 },
  ]);
  await apply("a1");
  assert(!existsSync(p));
  const state = () => JSON.parse(readFileSync(file));
  assert.equal(state().lastEditorChangeId, "a1");
  assert.notEqual(rev(), original);
  assert.equal(state().workingHashes.wld, hash(readFileSync(target)));
  assert.ok(
    gunzipSync(Buffer.from(readFileSync(join(dir, "view/0.txt"), "utf8"), "base64")).equals(readFileSync(target)),
  );
  await apply("a1");
  const before = rev();
  stage("a2", original, [{ layer: "wall", id: null }]);
  await assert.rejects(apply("a2"), /revision|changed/i);
  assert.equal(rev(), before);
  stage("a3", before, [{ layer: "wall", id: null }]);
  await apply("a3");
  const w = await open(file),
    tiles = w.wld.worldTiles.tiles;
  assert.deepEqual(tiles.getTile(3, 4), { blockId: 0, liquidType: 1, liquidAmount: 128 });
  assert.deepEqual(tiles.getTile(5, 4), {});
  const revision = rev();
  tiles.setTile(3, 4, { blockId: 8 });
  await save(w);
  assert.notEqual(rev(), revision);
  assert.equal(state().lastEditorChangeId, undefined);
  assert.equal(state().workingHashes.wld, hash(readFileSync(target)));
  await assert.rejects(command("../" + path + " invalid", { cwd }));
});
