import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { decodePng } from "../.pi/lib/art-png.ts";
import { runWorldCommand } from "../tools/world/generate.ts";
import { open, save } from "../tools/world/edit.mjs";
import { fixtureWorld, name, seed, width, height } from "./fixtures/world.mjs";

const project = "your_mods/test";
const json = (file) => JSON.parse(readFileSync(file));
function setup(t) {
  const cwd = mkdtempSync(join(tmpdir(), "world-candidates-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const root = join(cwd, project);
  mkdirSync(root, { recursive: true });
  writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify({ gameDir: cwd, gameBuild: "27049944" }));
  const requests = [],
    lines = [];
  const services = {
    print: (line) => lines.push(line),
    createGenerator: async () => async (options, dir) => {
      requests.push(options);
      writeFileSync(join(dir, "world.wld"), fixtureWorld({ skyblock: requests.length === 2 }));
    },
  };
  const run = (...args) => runWorldCommand([project, ...args], cwd, services);
  const receipts = () =>
    lines.filter((s) => s.startsWith("PASS: World candidate ")).map((s) => JSON.parse(s.slice(s.indexOf("{"))));
  return { root, cwd, requests, lines, services, run, receipts };
}
test("generation uses the saved header, returns maps, and selects independent working copies", async (t) => {
  const { root, requests, lines, run, receipts } = setup(t);
  await run("--count", "2", "--name", "Lake", "--evil", "crimson");
  assert.notEqual(requests[0].seed, requests[1].seed);
  assert.equal(requests[1].evil, "crimson");
  const [a, b] = receipts();
  assert.notEqual(a.id, b.id);
  assert.equal(existsSync(join(root, "worlds")), false);
  for (const entry of [a, b]) {
    assert.equal(entry.directory, join(realpathSync.native(root), ".preview", "candidates", entry.id));
    const snap = json(entry.snapshot);
    assert.equal(snap.name, name);
    assert.equal(snap.seedText, seed);
    assert.deepEqual(snap.spawn, { x: 123, y: 321 });
    assert.equal(snap.flags.skyblock, entry === b);
    assert.equal(snap.chests[0].items[0].id, 2350);
    assert.equal(snap.tileCounts[0], 1);
    assert.equal(json(entry.survey).surfaceProfile.length, width);
    assert.equal(decodePng(readFileSync(entry.map)).width, 1600);
    assert.ok(decodePng(readFileSync(entry.spawn)).width > 0);
    await run("--select", entry.id);
    assert.ok(lines.at(-1).includes("your_mods/test/worlds/" + entry.id + "/project.world.json"));
  }
  const dir = join(root, "worlds", a.id),
    file = join(dir, "project.world.json");
  const manifest = json(file);
  assert.deepEqual([manifest.width, manifest.height, manifest.seed], [width, height, seed]);
  assert.deepEqual(manifest.working, { wld: "working/world.wld" });
  assert.equal(manifest.original.wld, "original/world.wld");
  const w = await open(file);
  w.wld.worldTiles.tiles.setTile(6, 7, { blockId: 1 });
  await save(w);
  writeFileSync(join(dir, "view", "notes.txt"), "keep");
  writeFileSync(join(dir, "view", "0.txt"), "corrupt");
  await run("--select", a.id);
  assert.equal(requests.length, 2);
  assert.equal(readFileSync(join(dir, "view", "notes.txt"), "utf8"), "keep");
  assert.ok(readFileSync(join(dir, "original/world.wld")).equals(fixtureWorld()));
  assert.ok(
    readFileSync(join(root, "worlds", b.id, "working/world.wld")).equals(fixtureWorld({ skyblock: true })),
  );
  const current = readFileSync(join(dir, "working/world.wld"));
  assert.equal((await open(file)).wld.worldTiles.tiles.getTile(6, 7).blockId, 1);
  assert.equal(json(join(dir, "view/meta.json")).sha256, createHash("sha256").update(current).digest("hex"));
  assert.ok(gunzipSync(Buffer.from(readFileSync(join(dir, "view/0.txt"), "utf8"), "base64")).equals(current));
});
test("a full seed reaches the generator intact and a failed request leaves no pending world", async (t) => {
  const { root, requests, run, services, receipts } = setup(t);
  const text = "1.1.1.256." + "y".repeat(40);
  await run("--seed", text);
  assert.equal(requests[0].seed, text);
  services.createGenerator = async () => async () => {
    throw Error("cancelled");
  };
  await assert.rejects(run(), /cancelled/);
  assert.deepEqual(readdirSync(join(root, ".preview/candidates")), [receipts()[0].id]);
  await assert.rejects(run("--select", "../test"));
  await assert.rejects(run("--count", "0"));
  await assert.rejects(run("--mod"));
});
