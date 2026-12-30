import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import test from "node:test";
import { sha } from "../.pi/lib/mod-artifacts.ts";
import { installWorld } from "../.pi/lib/world-installation.ts";
import { fixtureWorld } from "./fixtures/world.mjs";

function put(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
}

function setup(t) {
  const cwd = mkdtempSync(join(tmpdir(), "vanilla worlds "));
  const home = realpathSync.native(cwd);
  const key = process.platform === "win32" ? "USERPROFILE" : "HOME";
  const previous = process.env[key];
  process.env[key] = home;
  t.after(() => {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
    rmSync(cwd, { recursive: true, force: true });
  });
  assert.equal(homedir(), home);
  const base = join(home, ".gamer-agent-pi", "terraria-modder");
  const packs = join(base, "TerrariaModder", "WorldPacks");
  const player = join(base, "player");
  put(join(player, ".mintlab/version"), "1");
  const make = (project, id) => {
    const mod = join(cwd, "your_mods", project);
    const root = join(mod, "worlds", id);
    const manifest = join(root, "project.world.json");
    const source = join(root, "working", "world.wld");
    const target = join(packs, project, id + ".wld");
    put(manifest, JSON.stringify({ version: 1, name: "Lake", working: { wld: "working/world.wld" } }));
    put(source, fixtureWorld());
    const install = (hash = sha(source)) => installWorld(cwd, mod, relative(cwd, manifest), "install", hash);
    const uninstall = () => installWorld(cwd, mod, manifest, "uninstall");
    return { mod, root, manifest, source, target, install, uninstall };
  };
  return { cwd, base, packs, player, make };
}

test("install, update and remove only the selected template, preserving saves, F6 and package records", async (t) => {
  const { base, player, make } = setup(t);
  const a = make("garden", "small"),
    b = make("garden", "large"),
    c = make("castle", "small");
  const protectedFiles = [
    join(player, "Worlds", "small.wld"),
    join(player, "Players", "hero.plr"),
    join(player, ".mintlab", "enabled-mods.client.json"),
    join(base, "TerrariaModder", "mods", "garden", "manifest.json"),
    join(a.mod, ".pi-mod.json"),
    join(a.mod, "obj/validation/current.json"),
    join(a.mod, "pack/pack.json"),
    join(a.root, "original/world.wld"),
  ];
  protectedFiles.forEach((file, i) => put(file, "keep-" + i));
  for (const w of [a, b, c]) {
    const result = await w.install();
    assert.equal(result.path, w.target);
    assert.deepEqual(readFileSync(w.target), readFileSync(w.source));
  }
  const old = sha(a.source);
  put(a.source, fixtureWorld({ skyblock: true }));
  await assert.rejects(a.install(old), /WORLD_CHANGED/);
  assert.equal(sha(a.target), old);
  await a.install();
  await a.install();
  assert.equal(sha(a.target), sha(a.source));
  rmSync(a.source);
  assert.equal((await a.uninstall()).path, a.target);
  assert(!existsSync(a.target));
  assert.equal(sha(b.target), old);
  assert.equal(sha(c.target), old);
  assert.deepEqual(readdirSync(dirname(a.target)), ["large.wld"]);
  protectedFiles.forEach((file, i) => assert.equal(readFileSync(file, "utf8"), "keep-" + i));
});

test("a stale selection, changed template or unknown owner cannot overwrite or remove files", async (t) => {
  const { cwd, make } = setup(t);
  const a = make("garden", "first"),
    b = make("garden", "second"),
    other = make("castle", "first");
  await assert.rejects(installWorld(cwd, other.mod, a.manifest, "install", sha(a.source)));
  assert(!existsSync(a.target) && !existsSync(other.target));
  put(a.target, "other project");
  await b.install();
  put(b.target, "replaced externally");
  for (const w of [a, b]) {
    const hash = sha(w.target);
    await assert.rejects(w.install(), /WORLD_INSTALL_CONFLICT/);
    await assert.rejects(w.uninstall(), /WORLD_INSTALL_CONFLICT/);
    assert.equal(sha(w.target), hash);
  }
});

test("a live player blocks installation and removal without losing the previous template", async (t) => {
  const { player, make } = setup(t);
  const a = make("garden", "first");
  await a.install();
  const hash = sha(a.target);
  const running = join(player, ".mintlab", "running");
  put(running, String(process.pid));
  put(a.source, fixtureWorld({ skyblock: true }));
  await assert.rejects(a.install(), /LAB_BUSY/);
  await assert.rejects(a.uninstall(), /LAB_BUSY/);
  assert.equal(sha(a.target), hash);
  rmSync(running);
  await a.uninstall();
  assert(!existsSync(a.target));
});

test("a linked working directory or installed project cannot redirect a template operation", async (t) => {
  const { make, player } = setup(t);
  const a = make("garden", "first");
  const saves = join(player, "Worlds");
  put(join(saves, "first.wld"), "player progress");
  put(join(saves, "world.wld"), fixtureWorld());
  const working = dirname(a.source);
  rmSync(working, { recursive: true });
  symlinkSync(saves, working, "junction");
  await assert.rejects(a.install(), /LINK/);
  assert(!existsSync(a.target));
  rmSync(working, { recursive: true });
  put(a.source, fixtureWorld());
  await a.install();
  const dest = dirname(a.target);
  rmSync(dest, { recursive: true });
  symlinkSync(saves, dest, "junction");
  await assert.rejects(a.install(), /LINK/);
  await assert.rejects(a.uninstall(), /LINK/);
  assert.equal(readFileSync(join(saves, "first.wld"), "utf8"), "player progress");
});

test("an unreadable receipt cannot claim a template and a missing installed copy can be repaired", async (t) => {
  const { make } = setup(t);
  const a = make("garden", "first");
  await a.install();
  rmSync(a.target);
  put(a.source, fixtureWorld({ skyblock: true }));
  await a.install();
  assert.equal(sha(a.source), sha(a.target));
  put(join(a.root, ".world-install.json"), "{");
  await assert.rejects(a.uninstall(), /WORLD_INSTALL_CONFLICT/);
  assert.equal(sha(a.source), sha(a.target));
});

test("a receipt from another selection does not confer ownership, even with identical world bytes", async (t) => {
  const { make } = setup(t);
  const a = make("garden", "one"),
    b = make("garden", "two");
  await a.install();
  put(b.target, readFileSync(a.target));
  put(join(b.root, ".world-install.json"), readFileSync(join(a.root, ".world-install.json")));
  await assert.rejects(b.uninstall(), /WORLD_INSTALL_CONFLICT/);
  await assert.rejects(b.install(), /WORLD_INSTALL_CONFLICT/);
  assert.equal(sha(a.target), sha(b.target));
});
