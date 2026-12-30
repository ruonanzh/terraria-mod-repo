import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import register from "../.pi/extensions/mod-install.ts";
import { readWld, writeWld } from "../vendor/terraria-world-file/codec.mjs";
import { fixtureWorld, name } from "./fixtures/world.mjs";

function put(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
}

function setup(t) {
  const cwd = mkdtempSync(join(tmpdir(), "direct worlds "));
  const save = join(cwd, "Terraria");
  const key = process.platform === "win32" ? "USERPROFILE" : "HOME";
  for (const [k, path] of [[key, cwd], ["TERRARIA_TEST_SAVE", save]]) {
    const old = process.env[k];
    process.env[k] = path;
    t.after(() => {
      if (old === undefined) delete process.env[k];
      else process.env[k] = old;
    });
  }
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  assert.equal(homedir(), cwd);
  const modDir = "your_mods/garden";
  const mod = join(cwd, modDir);
  const world = modDir + "/worlds/lake/project.world.json";
  const root = dirname(join(cwd, world));
  const source = join(root, "working/world.wld");
  put(join(cwd, world), JSON.stringify({ version: 1, name: "Old name", working: { wld: "working/world.wld" } }));
  put(source, fixtureWorld());
  const ctx = { cwd, sessionManager: { getEntries: () => [{ customType: "mod", type: "custom", data: { modPath: mod } }] } };
  let tool;
  register({ registerTool(t) { tool = t; } });
  const run = (opts = {}) => tool.execute("test", { modDir, world, ...opts }, undefined, undefined, ctx);
  const install = async (args) => {
    const { details, content } = await run(args);
    assert.equal(details.ok, true, content[0].text);
    const { path, name } = details;
    assert.ok(content[0].text.includes("World: " + name + "\nFile: " + path));
    return { path, name, data: await readWld(readFileSync(path)), text: content[0].text };
  };
  return { cwd, mod, root, source, run, install, worlds: join(save, "Worlds"), player: join(cwd, ".gamer-agent-pi/terraria-modder/player") };
}

test("each installation adds a playable save, preserving the working copy, progress and other files", async (t) => {
  const { mod, root, worlds, source, install, run } = setup(t);
  const keep = [join(mod, ".pi-mod.json"), join(mod, "pack/pack.json"), join(mod, "obj/validation/current.json"), join(root, "original/world.wld")];
  for (const path of keep) put(path, "keep");
  const first = await install();
  assert.equal(dirname(first.path), worlds);
  assert.match(first.text, /Client: Terraria\n/);
  assert.equal(first.name, name);
  const original = readFileSync(source);
  const progress = first.data;
  const firstId = progress.header.guid;
  progress.chests.chests[0].name = "My progress";
  put(first.path, writeWld(progress));
  const played = readFileSync(first.path);
  const second = await install({ target: "vanilla" });
  assert.equal(second.name, name + " (2)");
  assert.equal(second.data.header.mapName, second.name);
  assert.equal(second.data.footer.signoff2, second.name);
  assert.notDeepEqual(firstId, second.data.header.guid);
  assert.notDeepEqual(firstId, (await readWld(original)).header.guid);
  assert.notEqual(first.path, second.path);
  assert.equal(second.data.chests.chests[0].name, "Supplies");
  // Reverting just the new name and GUID should restore every source byte.
  second.data.header.mapName = name;
  second.data.header.guid = (await readWld(original)).header.guid;
  assert.deepEqual(Buffer.from(writeWld(second.data)), original);
  assert.deepEqual(readFileSync(source), original);
  put(source, fixtureWorld({ skyblock: true }));
  const third = await install();
  assert.equal(third.name, name + " (3)");
  assert.equal(third.data.header.skyblockWorld, true);
  const removal = await run({ action: "uninstall" });
  assert.match(removal.content[0].text, /^FAIL: Installed worlds are player saves\.\nNEXT: .*delete the world/);
  assert.deepEqual(readFileSync(first.path), played);
  assert.equal(readdirSync(worlds).length, 3);
  assert(!existsSync(join(root, ".world-install.json")));
  for (const path of keep) assert.equal(readFileSync(path, "utf8"), "keep");
});

test("use the display name inside each world and leave unrelated and unreadable saves untouched", async (t) => {
  const { root, source, worlds, install } = setup(t);
  const data = await readWld(fixtureWorld());
  data.header.mapName = "Star Island";
  put(join(worlds, "unnamed.wld"), writeWld(data));
  put(join(worlds, "broken.wld"), "bad data");
  put(join(root, ".world-install.json"), "legacy");
  data.header.mapName = "STAR ISLAND";
  put(source, writeWld(data));
  const next = await install();
  assert.equal(next.name, "STAR ISLAND (2)");
  assert.equal(readFileSync(join(worlds, "broken.wld"), "utf8"), "bad data");
  assert.equal(readFileSync(join(root, ".world-install.json"), "utf8"), "legacy");
});

test("concurrent installations of the same world have distinct names and map IDs", async (t) => {
  const { install, source, worlds } = setup(t);
  const name = "Star / Island: \u6c34\u6676";
  const data = await readWld(fixtureWorld());
  data.header.mapName = name;
  put(source, writeWld(data));
  const saves = await Promise.all([install(), install()]);
  for (const save of saves) {
    assert.equal(dirname(save.path), worlds);
    assert.equal(save.data.header.mapName, save.name);
    assert.equal(save.data.footer.signoff2, save.name);
  }
  assert.deepEqual(new Set(saves.map((save) => save.name)), new Set([name, name + " (2)"]));
  assert.notEqual(saves[0].path, saves[1].path);
  assert.notDeepEqual(saves[0].data.header.guid, saves[1].data.header.guid);
});

test("TerrariaModder uses separate saves, independent names and the existing player guard", async (t) => {
  const { player, worlds, run, install } = setup(t);
  const args = { target: "modder" };
  if (process.platform !== "darwin") {
    assert.equal((await run(args)).details.ok, false);
    assert(!existsSync(worlds) && !existsSync(player));
    return;
  }
  const a = await install(args);
  assert.equal(dirname(a.path), join(player, "Worlds"));
  assert.match(a.text, /Client: TerrariaModder\n/);
  assert.equal(readFileSync(join(player, ".mintlab/version"), "utf8").trim(), "1");
  assert(!existsSync(worlds));
  put(join(player, ".mintlab/running"), String(process.pid));
  assert.match((await run(args)).content[0].text, /LAB_BUSY/);
  const b = await install();
  assert.equal(a.name, b.name);
  assert.notDeepEqual(a.data.header.guid, b.data.header.guid);
});

test("linked working or destination directories cannot redirect installation", async (t) => {
  const { worlds, cwd, source, run } = setup(t);
  const outside = join(cwd, "outside");
  put(join(outside, "world.wld"), fixtureWorld());
  rmSync(dirname(source), { recursive: true });
  symlinkSync(outside, dirname(source), "junction");
  assert.equal((await run()).details.ok, false);
  rmSync(dirname(source));
  put(source, fixtureWorld());
  mkdirSync(dirname(worlds), { recursive: true });
  symlinkSync(outside, worlds, "junction");
  assert.equal((await run()).details.ok, false);
  assert.deepEqual(readdirSync(outside), ["world.wld"]);
});
