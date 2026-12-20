import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { paths, readPaths } from "../.pi/lib/game-paths.ts";
for (const mode of ["same", "split", "vanilla"])
  test("Steam " + mode, (t) => {
    const cwd = mkdtempSync(join(tmpdir(), "Game – path "));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    const a = join(cwd, "a"),
      b = mode === "same" ? a : join(cwd, "b");
    const opts = { steamRoots: [a], save: join(cwd, "Isolated") };
    function app(root, id, name, file) {
      const dir = join(root, "steamapps/common", name);
      mkdirSync(join(dir, "Content"), { recursive: true });
      writeFileSync(
        join(dir, file),
        Buffer.from(
          "ProductVersion\0" +
            (id === 105600
              ? "1.4.6.2"
              : "1.4.4.9+2026.10.3.1|2026.10|stable|Stable|test") +
            "\0",
          "utf16le",
        ),
      );
      writeFileSync(
        join(root, "steamapps/appmanifest_" + id + ".acf"),
        '"appid" "' + id + '" "installdir" "' + name + '" "buildid" "42"',
      );
      return dir;
    }
    const game = app(b, 105600, "Terraria", "Terraria.exe");
    mkdirSync(join(a, "steamapps"), { recursive: true });
    writeFileSync(
      join(a, "steamapps/libraryfolders.vdf"),
      '"path" "' + b + '"',
    );
    const tml =
      mode === "vanilla"
        ? undefined
        : app(b, 1281930, "tModLoader", "tModLoader.dll");
    const state = join(cwd, ".gamer-agent.local.json");
    assert.equal(paths(cwd, "check", {}, opts).ok, false);
    assert.ok(!existsSync(state));
    assert.equal(paths(cwd, "auto", {}, opts).ok, true);
    const p = readPaths(cwd);
    assert.equal(p.gameDir, game);
    assert.equal(p.gameBuild, "42");
    assert.equal(p.gameVersion, "1.4.6.2");
    assert.equal(p.tmlBranch, undefined);
    assert.equal(p.tmlDir, undefined);
    assert.equal(p.modInstallDir, p.packRoot);
    assert.equal(p.packRoot, join(opts.save, "ResourcePacks"));
    assert.ok(!existsSync(opts.save));
    const before = readFileSync(state);
    assert.equal(paths(cwd, "check", {}, opts).ok, true);
    assert.equal(paths(cwd, "check", { gameDir: cwd }, opts).ok, false);
    assert.deepEqual(readFileSync(state), before);
    const manual = app(join(cwd, "c"), 105600, "Manual game", "Terraria.exe");
    assert.equal(paths(cwd, "set", { gameDir: manual }, opts).ok, true);
    assert.equal(readPaths(cwd).gameDir, manual);
    assert.equal(readPaths(cwd).tmlDir, undefined);
    assert.match(paths(cwd, "set", { gameDir: cwd }, opts).text, /WARN/);
  });

// Adapted from aota-mod-repo@4d2fb22 scripts/test-path-tools.mjs.
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "Paths "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const game = join(root, "steamapps/common/Terraria");
  mkdirSync(game, { recursive: true });
  writeFileSync(join(game, "Terraria.exe"), "");
  const state = join(root, ".gamer-agent.local.json");
  const opts = { steamRoots: [root], save: root };
  return { root, game, state, opts };
}
test("blank inputs never check remembered paths or record fallback directories", (t) => {
  const f = fixture(t);
  const cached = JSON.stringify({ gameDir: f.game });
  writeFileSync(f.state, cached);
  for (const blank of ["", " \t"]) {
    for (const arg of [{ gameDir: blank }]) {
      for (const mode of ["check", "set"])
        assert.throws(
          () => paths(f.root, mode, arg, f.opts),
          /INVALID_PATH_INPUT/,
        );
    }
  }
  assert.equal(readFileSync(f.state, "utf8"), cached);
});
test("Steam fallback preserves unrelated state and keeps unverified workshop unknown", (t) => {
  const f = fixture(t);
  writeFileSync(f.state, JSON.stringify({ custom: 42 }));
  assert.ok(paths(f.root, "auto", {}, f.opts).ok);
  const state = readPaths(f.root);
  assert.equal(state.gameDir, f.game);
  assert.equal(state.workshopDir, undefined);
  assert.equal(state.custom, 42);
  assert.doesNotMatch(paths(f.root, "check", {}, f.opts).text, /custom/);
});
test("explicit paths are trimmed before validation", (t) => {
  const f = fixture(t);
  assert.ok(paths(f.root, "check", { gameDir: " " + f.game + " " }, f.opts).ok);
});
test("changing loader copy invalidates cached assembly and readiness", (t) => {
  const f = fixture(t);
  writeFileSync(
    f.state,
    JSON.stringify({
      tmlDir: f.game,
      tmlAssembly: join(f.game, "Terraria.exe"),
      runtime: { ready: true },
    }),
  );
  assert.equal(readPaths(f.root).tmlAssembly, undefined);
  assert.equal(readPaths(f.root).runtime, undefined);
});

test("invalid workspace state is preserved until repaired or moved", (t) => {
  const f = fixture(t);
  for (const content of ["{", "null", "[]"]) {
    writeFileSync(f.state, content);
    assert.throws(() => paths(f.root, "auto", {}, f.opts), /STATE_READ/);
    assert.equal(readFileSync(f.state, "utf8"), content);
  }
});

test("an occupied state file is preserved and a failed write leaves no temporary file", async (t) => {
  const { readdirSync } = await import("node:fs");
  const f = fixture(t);
  mkdirSync(f.state);
  writeFileSync(join(f.state, "keep"), "original");
  assert.throws(
    () => paths(f.root, "set", { gameDir: f.game }, f.opts),
    /STATE_READ/,
  );
  assert.equal(readFileSync(join(f.state, "keep"), "utf8"), "original");
  assert.equal(
    readdirSync(f.root).some((name) =>
      name.startsWith(".gamer-agent.local.json.tmp-"),
    ),
    false,
  );
});

test("fallback identifies each invalid directory by product", (t) => {
  const f = fixture(t);
  const loader = join(f.root, "steamapps/common/tModLoader");
  mkdirSync(loader);
  writeFileSync(join(loader, "tModLoader.dll"), "");
  const result = paths(f.root, "set", { gameDir: "bad" }, f.opts);
  assert.match(result.text, /^PASS:/);
  for (const product of ["Terraria"])
    assert.ok(
      result.text.includes(
        "WARN: The supplied path for " + product + " is invalid.",
      ),
    );
});

test("ignore legacy loader state and readiness", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "legacy-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(
    join(cwd, ".gamer-agent.local.json"),
    JSON.stringify({
      tmlDir: cwd,
      runtime: { target: "tml", ready: true },
      other: true,
    }),
  );
  assert.deepEqual(readPaths(cwd), { other: true });
});
