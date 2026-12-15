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
    const game = app(a, 105600, "Terraria", "Terraria.exe");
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
    if (tml) assert.equal(p.tmlBranch, "stable");
    assert.equal(p.tmlDir, tml);
    assert.equal(p.modInstallDir, undefined);
    assert.equal(p.packRoot, join(opts.save, "ResourcePacks"));
    assert.ok(!existsSync(opts.save));
    const before = readFileSync(state);
    assert.equal(paths(cwd, "check", {}, opts).ok, true);
    assert.equal(paths(cwd, "check", { gameDir: cwd }, opts).ok, false);
    assert.deepEqual(readFileSync(state), before);
    const manual = app(join(cwd, "c"), 105600, "Manual game", "Terraria.exe");
    assert.equal(paths(cwd, "set", { gameDir: manual }, opts).ok, true);
    assert.equal(readPaths(cwd).gameDir, manual);
    assert.equal(readPaths(cwd).tmlDir, tml);
    assert.match(paths(cwd, "set", { gameDir: cwd }, opts).text, /WARN/);
  });
