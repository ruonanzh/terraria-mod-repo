import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { open, save } from "../tools/world/edit.mjs";
import { loadWorld } from "../tools/world/world.mjs";
import { fixtureWorld } from "./fixtures/world.mjs";

async function project(t) {
  const dir = await mkdtemp(join(tmpdir(), "vanilla-project-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = join(dir, "your_mods", "sample", "worlds");
  async function add(id) {
    const folder = join(root, id);
    const bytes = fixtureWorld({ skyblock: id === "sky" });
    for (const copy of ["working", "original"]) {
      await mkdir(join(folder, copy), { recursive: true });
      await writeFile(join(folder, copy, "world.wld"), bytes);
    }
    const manifest = join(folder, "project.world.json");
    await writeFile(manifest, JSON.stringify({
      version: 1, candidateId: id, working: { wld: "working/world.wld" },
      original: { wld: "original/world.wld" },
    }));
    return { manifest, folder, bytes, path: join(folder, "working", "world.wld") };
  }
  return { first: await add("first"), sky: await add("sky") };
}

test("edit only the chosen working world and keep successive edits on the same handle", async t => {
  const { first, sky } = await project(t);
  const world = await open(first.manifest);
  assert.deepEqual(Object.keys(world), ["wld"]);
  await save(world);
  assert.ok((await readFile(first.path)).equals(first.bytes));
  const tiles = world.wld.worldTiles.tiles;
  tiles.setTile(0, 1, { ...tiles.getTile(0, 1), wireRed: true });
  await save(world);
  assert.deepEqual((await loadWorld(first.path)).getTile(0, 1),
    { wallId: 1, liquidAmount: 96, liquidType: 1, wireRed: true });
  tiles.setTile(0, 2, { blockId: 1 });
  world.wld.chests.chests[0].items[0].stack = 5;
  await save(world);
  const result = await loadWorld(first.path);
  assert.equal(result.chests[0].items[0].stack, 5);
  assert.deepEqual(result.getTile(0, 2), { blockId: 1 });
  assert.equal(result.getTile(0, 1).wireRed, true);
  assert.ok((await readFile(join(first.folder, "original", "world.wld"))).equals(first.bytes));
  assert.ok((await readFile(sky.path)).equals(sky.bytes));
  assert.equal((await open(sky.manifest)).wld.header.skyblockWorld, true);
});

test("a failed save leaves the working world readable and can be corrected", async t => {
  const { first } = await project(t);
  const world = await open(first.manifest);
  const tiles = world.wld.worldTiles.tiles;
  tiles.setTile(0, 2, { ...tiles.getTile(0, 2), blockId: 1 });
  await assert.rejects(save(world), /tile edit/i);
  assert.ok((await readFile(first.path)).equals(first.bytes));
  tiles.setTile(0, 2, { blockId: 1 });
  await save(world);
  assert.deepEqual(await readdir(join(first.folder, "working")), ["world.wld"]);
  await writeFile(first.path, first.bytes.subarray(0, -2));
  await assert.rejects(open(first.manifest), /section|bounds/i);
});

test("a manifest cannot redirect edits to another world or the original save", async t => {
  const { first, sky } = await project(t);
  const metadata = JSON.parse(await readFile(first.manifest, "utf8"));
  metadata.working.wld = metadata.original.wld;
  await writeFile(first.manifest, JSON.stringify(metadata));
  await assert.rejects(open(first.manifest));
  await rm(join(sky.folder, "working"), { recursive: true });
  await symlink(join(first.folder, "working"), join(sky.folder, "working"), "junction");
  await assert.rejects(open(sky.manifest));
  await assert.rejects(open(first.path));
});

test("a new unnamed chest uses the supplied slots and keeps other chest capacities", async t => {
  const { first } = await project(t);
  const world = await open(first.manifest);
  const items = Array(40).fill(null);
  items[0] = { id: 8, stack: 50, prefix: 0 };
  world.wld.chests.chests.push({ position: { x: 52, y: 16 }, name: "", items });
  await save(world);
  const { chests } = await loadWorld(first.path);
  assert.deepEqual(chests.map(c => c.maxItems), [2, 40]);
  assert.deepEqual(chests[1].items, items);
});
