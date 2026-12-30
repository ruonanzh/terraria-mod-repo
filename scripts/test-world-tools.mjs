import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import registerLint from "../.pi/extensions/mod-lint.ts";
import registerInstaller from "../.pi/extensions/mod-install.ts";
import { fixtureWorld } from "./fixtures/world.mjs";
import { readWld, writeWld } from "../vendor/terraria-world-file/codec.mjs";

function setup(t) {
  const cwd = mkdtempSync(join(tmpdir(), "vanilla worlds "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/expedition",
    mod = join(cwd, modDir);
  const world = modDir + "/worlds/first/project.world.json",
    base = dirname(join(cwd, world));
  const target = join(base, "working/world.wld"),
    receipt = join(mod, "obj/validation/current.json");
  mkdirSync(join(base, "working"), { recursive: true });
  writeFileSync(join(cwd, world), JSON.stringify({ version: 1, working: { wld: "working/world.wld" } }));
  writeFileSync(target, fixtureWorld());
  const ctx = {
    cwd,
    sessionManager: { getEntries: () => [{ type: "custom", customType: "mod", data: { modPath: mod } }] },
  };
  const tools = {};
  const pi = {
    registerTool(t) {
      tools[t.name] = t;
    },
  };
  registerLint(pi);
  registerInstaller(pi);
  const run = (key, args = { world }, signal) =>
    tools[key].execute("test", { modDir, ...args }, signal, undefined, ctx);
  return { run, modDir, world, mod, base, target, receipt, ctx, cwd };
}

test("world checks stay offline, read the working file and leave package receipts alone", async (t) => {
  const { run, world, mod, receipt, target } = setup(t);
  const select = await run("validate_mod", {});
  assert.match(select.content[0].text, /^FAIL:.*\nNEXT: .*project\.world\.json/);
  assert(!existsSync(receipt));
  mkdirSync(dirname(receipt), { recursive: true });
  writeFileSync(receipt, "keep");
  mkdirSync(join(mod, "pack"));
  const main = await run("validate_mod");
  const text = main.content[0].text;
  assert.match(text, /^PASS:.*\nWorld: Lake Fixture/);
  assert.ok(text.includes("[Open in World Editor](" + world + ")"));
  assert.ok(
    text.includes("[World file](" + dirname(world).replaceAll("\\", "/") + "/working/world.wld)"),
  );
  assert(!text.includes("WARN"));
  const bytes = fixtureWorld();
  const data = await readWld(bytes);
  const { tiles } = data.worldTiles;
  for (let x = 0; x < 2; x++)
    for (let y = 0; y < 2; y++)
      tiles.setTile(55 + x, 26 + y, { blockId: 21, frameX: x * 18, frameY: y * 18 });
  writeFileSync(target, writeWld(data));
  const warning = await run("validate_mod");
  assert.equal(warning.details.ok, true);
  assert.match(warning.content[0].text, /WARN: Missing Chest record for Containers at \(55, 26\)/);
  assert.equal(readFileSync(receipt, "utf8"), "keep");
  writeFileSync(target, bytes.subarray(0, -1));
  for (const key of ["validate_mod", "install_mod"]) {
    const broken = await run(key);
    assert.equal(broken.details.ok, false);
    assert.match(broken.content[0].text, /^FAIL: Invalid world file[\s\S]+NEXT:/);
  }
  assert.equal(readFileSync(receipt, "utf8"), "keep");
});
test("world tools respect the selected project and cancellation", async (t) => {
  const { run, mod, world, cwd, ctx } = setup(t);
  const other = join(cwd, "your_mods/other");
  mkdirSync(other);
  for (const key of ["validate_mod", "install_mod"])
    await assert.rejects(run(key, { world, modDir: relative(cwd, other) }), /WRONG_MOD/);
  await assert.rejects(run("validate_mod", { world }, AbortSignal.abort()), { name: "AbortError" });
  const blocked = await run("install_mod", { world });
  assert.match(blocked.content[0].text, /^FAIL: TerrariaModder is unavailable.*\nNEXT:/);
  assert(!existsSync(join(mod, ".pi-mod.json")));
  ctx.sessionManager.getEntries = () => [];
  await assert.rejects(run("install_mod", { world, action: "uninstall" }), /NO_BOUND_MOD/);
});

test(
  "install_mod checks the deployed player, copies the validated world and removes only the template",
  {
    skip: process.platform !== "darwin",
  },
  async (t) => {
    const { run, world, cwd, target } = setup(t);
    const home = process.env.HOME;
    t.after(() => {
      process.env.HOME = home;
    });
    process.env.HOME = cwd;
    const { playerRuntime } = await import("../.pi/lib/player.ts");
    const put = (p, data) => {
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, data);
    };
    const sourceDir = join(cwd, "local-fork"),
      app = join(cwd, "Terraria.app");
    put(join(cwd, ".gamer-agent.local.json"), JSON.stringify({ gameDir: cwd }));
    for (const f of [
      "run-mac.sh",
      "build/mac/MintLab.exe",
      "build/mac/TerrariaModder/core/TerrariaModder.Core.dll",
    ])
      put(join(sourceDir, f), "old");
    put(
      join(sourceDir, "macOS/create-player-app.sh"),
      'mkdir -p "$1/Contents/MacOS"; echo "$2" > "$1/Contents/MacOS/TerrariaModder"; chmod +x "$1/Contents/MacOS/TerrariaModder"; touch "$1/Contents/Info.plist"',
    );
    const deploy = (commit) => playerRuntime({ app, sourceDir, commit }, true);
    await deploy("old");
    assert.match((await run("install_mod")).content[0].text, /^FAIL: TerrariaModder is unavailable/);
    put(join(sourceDir, "run-mac.sh"), "TERRARIAMODDER_WORLDPACKS=presets");
    await deploy("new");
    const base = join(cwd, ".gamer-agent-pi/terraria-modder"),
      save = join(base, "player/Worlds/example.wld");
    put(join(base, "player/.mintlab/version"), "1");
    put(save, "keep");
    const installed = await run("install_mod");
    assert.match(installed.content[0].text, /^PASS: World preset installed[\s\S]*World Presets/);
    const file = join(base, "TerrariaModder/WorldPacks/expedition/first.wld");
    assert.ok(readFileSync(file).equals(readFileSync(target)));
    const bytes = fixtureWorld();
    const data = await readWld(bytes);
    for (let x = 0; x < 2; x++)
      for (let y = 0; y < 2; y++)
        data.worldTiles.tiles.setTile(56 + x, 20 + y, { blockId: 21, frameX: x * 18, frameY: y * 18 });
    put(target, writeWld(data));
    const update = await run("install_mod", { world, action: "install" });
    assert.match(update.content[0].text, /^PASS:[\s\S]*WARN: Missing Chest/);
    assert.ok(readFileSync(file).equals(readFileSync(target)));
    put(target, "bad");
    assert.equal((await run("install_mod")).details.ok, false);
    assert.equal(readFileSync(file).length > 3, true);
    assert.match(
      (await run("install_mod", { world, action: "uninstall" })).content[0].text,
      /^PASS: World preset removed/,
    );
    assert(!existsSync(file));
    assert.equal(readFileSync(save, "utf8"), "keep");
  },
);
