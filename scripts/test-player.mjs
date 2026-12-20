import { test } from "node:test";
import assert from "node:assert/strict";
import {
  realpathSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  existsSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
function put(path, value = "test") {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value);
}
function fixture(t) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "player \u4e2d\u6587 ")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = join(home, ".gamer-agent-pi/terraria-modder");
  const sourceDir = join(home, "source");
  const env = { sourceDir, app: join(home, "Terraria.app"), commit: "test" };
  const app = join(home, "Applications/TerrariaModder.app");
  return { home, root, sourceDir, env, app };
}
test(
  "player deployment repairs missing app, rejects strangers and preserves old version",
  { skip: process.platform === "win32" },
  async (t) => {
    const { playerRuntime } = await import("../.pi/lib/player.ts");
    const { home, root, sourceDir, env, app } = fixture(t);
    const deploy = (guide = true) => playerRuntime(env, guide, false, home);
    for (const name of [
      "run-mac.sh",
      "build/mac/MintLab.exe",
      "build/mac/TerrariaModder/core/TerrariaModder.Core.dll",
    ])
      put(join(sourceDir, name));
    const script = join(sourceDir, "macOS/create-player-app.sh");
    put(
      script,
      'mkdir -p "$1/Contents/MacOS"; echo "$2" > "$1/Contents/MacOS/TerrariaModder"; chmod +x "$1/Contents/MacOS/TerrariaModder"; touch "$1/Contents/Info.plist"',
    );
    await assert.rejects(deploy(false), /PLAYER_APP_MISSING/);
    assert(!existsSync(root));
    assert.equal((await deploy()).app, app);
    await deploy(false);
    await deploy();
    rmSync(app, { recursive: true });
    await assert.rejects(deploy(false), /PLAYER_APP_MISSING/);
    await deploy();
    const scriptCopy = join(root, "runtime/mac/run-mac.sh");
    put(scriptCopy, "changed");
    await assert.rejects(deploy(false));
    await deploy();
    const old = join(root, "data");
    put(join(old, ".mintlab/version"), "1");
    put(join(old, "Worlds/incomplete.wld.moddata.saving"));
    put(join(sourceDir, "run-mac.sh"), "upgrade");
    await assert.rejects(
      playerRuntime({ ...env, commit: "upgrade" }, true, true, home),
      /INVALID_LAB/,
    );
    await deploy(false);
    assert.equal(readFileSync(scriptCopy, "utf8"), "test");
    assert(!existsSync(join(root, "player")));
    rmSync(old, { recursive: true });
    symlinkSync(sourceDir, old);
    assert.equal((await deploy(false)).legacy, undefined);
    await assert.rejects(
      playerRuntime(env, true, true, home),
      /INVALID_LAB|LINK/,
    );
    assert.equal(readFileSync(scriptCopy, "utf8"), "test");
    rmSync(old);
    symlinkSync(sourceDir, join(root, "player"));
    await assert.rejects(deploy(), /INVALID_LAB/);
    assert.equal(readFileSync(scriptCopy, "utf8"), "test");
    rmSync(join(root, "player"));
    put(script, "exit 2");
    await assert.rejects(deploy());
    assert.equal(readFileSync(scriptCopy, "utf8"), "test");
    rmSync(app, { recursive: true });
    put(join(app, "foreign"));
    await assert.rejects(deploy(), /OCCUPIED/);
    rmSync(app, { recursive: true });
    symlinkSync(root, app);
    await assert.rejects(deploy(), /LINK/);
  },
);
test("legacy copy excludes preferences and refuses incomplete or occupied saves", async (t) => {
  const { copyProgress } = await import("../.pi/lib/player.ts");
  const { root } = fixture(t);
  const old = join(root, "data"),
    dest = join(root, "player");
  put(join(old, ".mintlab/version"), "1");
  put(join(old, ".mintlab/enabled-mods.client.json"), '["a"]');
  put(join(old, "Players/person.plr"));
  put(join(old, "Worlds/w.wld.tmp"));
  await assert.rejects(copyProgress(root), /INVALID_LAB/);
  rmSync(join(old, "Worlds/w.wld.tmp"));
  for (const name of [
    "Worlds/w.wld.moddata.saving",
    "Players/p.plr.terrariamodder-transaction",
    "Players/p.plr.writing-123",
  ]) {
    put(join(old, name));
    await assert.rejects(copyProgress(root), /INVALID_LAB/);
    rmSync(join(old, name));
  }
  await copyProgress(root);
  assert(!existsSync(join(dest, ".mintlab/enabled-mods.client.json")));
  for (const p of [dest, old])
    assert.equal(readFileSync(join(p, "Players/person.plr"), "utf8"), "test");
  await assert.rejects(copyProgress(root), /INVALID_LAB/);
});

test(
  "uninstall respects player lock and rolls back the ID selection with receipt",
  { skip: process.platform === "win32" },
  async (t) => {
    const { install } = await import("../.pi/lib/mod-installation.ts");
    const { treeHash } = await import("../.pi/lib/mod-artifacts.ts");
    const { home, root } = fixture(t);
    const prior = process.env.HOME;
    process.env.HOME = home;
    t.after(() => (process.env.HOME = prior));
    const mod = join(home, "your_mods/example"),
      target = join(root, "TerrariaModder/mods/example");
    const gameAssembly = join(home, "Terraria.exe");
    put(gameAssembly);
    put(
      join(home, ".gamer-agent.local.json"),
      JSON.stringify({ gameAssembly }),
    );
    put(
      join(target, "manifest.json"),
      readFileSync("reference/example_mod/mint_ping/modder/manifest.json"),
    );
    put(
      join(mod, ".pi-mod.json"),
      JSON.stringify({
        project: "example",
        installedDir: "example",
        name: "mint-ping",
        kind: "modder",
        hash: treeHash(target),
      }),
    );
    const state = join(root, "player/.mintlab"),
      prefs = join(state, "enabled-mods.client.json");
    put(join(state, "version"), "1");
    put(join(state, "running"), String(process.pid));
    const original = '["mint-ping","other"]';
    put(prefs, original);
    await assert.rejects(install(mod, "uninstall"), /LAB_BUSY/);
    rmSync(join(state, "running"));
    await assert.rejects(
      install(mod, "uninstall", {
        beforeReceipt() {
          throw Error("fault");
        },
      }),
      /fault/,
    );
    assert.equal(readFileSync(prefs, "utf8"), original);
    assert(existsSync(target));
    assert((await install(mod, "uninstall")).ok);
    assert.deepEqual(JSON.parse(readFileSync(prefs)), ["other"]);
  },
);

test("path check targets player and ignores stale legacy data", async (t) => {
  const { home, root } = fixture(t);
  const { labPaths } = await import("../.pi/lib/modder-run.ts");
  put(join(root, "data/foreign"));
  assert.equal(labPaths(home).data, join(root, "player"));
  put(join(root, "player/foreign"));
  assert.throws(() => labPaths(home), /INVALID_LAB/);
});

test(
  "new ID starts disabled, same-ID upgrade preserves choice, removal clears only this ID, reinstall stays disabled",
  { skip: process.platform === "win32" },
  async (t) => {
    const { registerHooks } = await import("node:module");
    const { home, root } = fixture(t);
    const prior = process.env.HOME;
    process.env.HOME = home;
    t.after(() => (process.env.HOME = prior));
    const artifacts = new URL("../.pi/lib/mod-artifacts.ts", import.meta.url)
      .href;
    const hooks = registerHooks({
      resolve(specifier, ctx, next) {
        if (
          ctx.parentURL?.endsWith("mod-installation.ts?fixture") &&
          specifier === "./mod-artifacts.ts"
        )
          return { shortCircuit: true, url: artifacts + "?fixture" };
        return next(specifier, ctx);
      },
      load(url, ctx, next) {
        if (url !== artifacts + "?fixture") return next(url, ctx);
        return {
          shortCircuit: true,
          format: "module",
          source: `
   export * from "${artifacts}";
   import {files,treeHash} from "${artifacts}";
   export function verified(mod){
    const root=mod+"/modder";
    return Promise.resolve({kind:"modder",name:"mint-ping",root,list:files(root),artifactHash:treeHash(root)});
   }`,
        };
      },
    });
    t.after(() => hooks.deregister());
    const { install } = await import("../.pi/lib/mod-installation.ts?fixture");
    const mod = join(home, "your_mods/example"),
      gameAssembly = join(home, "Terraria.exe");
    put(gameAssembly);
    put(
      join(home, ".gamer-agent.local.json"),
      JSON.stringify({ gameAssembly }),
    );
    const source = join(mod, "modder/manifest.json");
    const manifest = JSON.parse(
      readFileSync("reference/example_mod/mint_ping/modder/manifest.json"),
    );
    put(source, JSON.stringify(manifest));
    put(join(mod, "modder/MintPing.dll"));
    const state = join(root, "player/.mintlab"),
      prefs = join(state, "enabled-mods.client.json");
    put(join(state, "version"), "1");
    const chosen = '["mint-ping","other"]';
    put(prefs, chosen);
    const assertChoice = async (action, expected) => {
      assert((await install(mod, action)).ok);
      assert.equal(readFileSync(prefs, "utf8"), expected);
    };
    await assertChoice("install", '["other"]');
    put(prefs, chosen);
    put(source, JSON.stringify({ ...manifest, version: "1.2.0" }));
    await assertChoice("install", chosen);
    assert.equal(
      JSON.parse(
        readFileSync(join(root, "TerrariaModder/mods/example/manifest.json")),
      ).version,
      "1.2.0",
    );
    await assertChoice("uninstall", '["other"]');
    await assertChoice("install", '["other"]');
  },
);
