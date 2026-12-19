import test from "node:test";
import assert from "node:assert/strict";
import { assess, runtime } from "../.pi/lib/runtime.ts";
import { paths, readPaths, savePaths } from "../.pi/lib/game-paths.ts";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("direct builds require matching .NET runtime, vanilla has no tML dependency", () => {
  assert.equal(assess("pack", true, false, [8], [8]).ok, true);
  assert.equal(assess("tml", true, true, [9], [9]).ok, false);
  assert.equal(assess("tml", true, true, [8], [9]).ok, true);
  assert.equal(assess("tml", true, true, [8], []).ok, false);
  assert.equal(assess("tml", true, false, [8], [8]).ok, false);
  assert.equal(assess("code", true, false, [8], []).ok, false);
});

test("prefer a complete .NET 8 toolchain over a newer incomplete candidate", async () => {
  const { probeDotnet } = await import("../.pi/lib/runtime.ts");
  const result = await probeDotnet(
    ["new", "complete", "old"],
    async (bin, arg) => {
      if (arg === "--list-runtimes")
        return (
          "Microsoft.NETCore.App " + (bin === "new" ? 9 : 8) + ".0.1 [root]"
        );
      return (bin === "old" ? 8 : 9) + ".0.100 [root]";
    },
  );
  assert.equal(result.path, "complete");
  assert.deepEqual(result.rt, [8]);
  assert.deepEqual(result.sdk, [9]);
});

// AOTA runtime readiness contract, adapted for instruction-only setup.
test("only missing prerequisites produce installation instructions", () => {
  const checked = assess("tml", true, false, [8], [9]);
  assert.match(checked.text, /^FAIL:/);
  assert.match(checked.text, /NEXT:.*install_runtime/);
  const loader = assess("tml", true, false, [8], [9], true);
  assert.match(loader.text, /"missing":\["tModLoader"\]/);
  assert.match(loader.text, /NEXT:.*1281930/);
  assert.doesNotMatch(loader.text, /dotnet.microsoft.com/);
  const sdk = assess("tml", true, true, [8], [7], true);
  assert.match(sdk.text, /SDK 8 or later/);
  assert.doesNotMatch(sdk.text, /1281930/);
  const runtime = assess("code", true, false, [9], [9], true);
  assert.match(runtime.text, /\.NET 8 runtime/);
  assert.doesNotMatch(runtime.text, /1281930/);
  assert.doesNotMatch(
    assess("pack", true, false, [8], [9], true).text,
    /NEXT:/,
  );
});

for (const target of ["pack", "tml", "code"]) {
  test("setup guidance retains target=" + target, () => {
    const { text } = assess(target, false, false, [], [], true);
    assert.match(text, /^FAIL:.*\nNEXT:/);
    assert.ok(
      text.includes("check_runtime with target=" + target + " after setup"),
    );
    assert.match(text, /This tool did not install software/);
    if (target === "tml")
      assert.match(
        text,
        /1281930.*Then run try_set_game_dir.*If tmlDir is still missing, ask the player.*run set_game_dir with tmlDir/,
      );
  });
}

test("all targets check .NET before reporting stale game paths", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "runtime-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(join(cwd, "Terraria.exe"), "");
  writeFileSync(join(cwd, "tModLoader.dll"), "");
  assert(
    paths(cwd, "set", { gameDir: cwd, tmlDir: cwd }, { steamRoots: [] }).ok,
  );
  const ready = async () => ({ path: "dotnet", rt: [8], sdk: [9] });
  for (const target of ["pack", "code", "tml"]) {
    assert((await runtime(cwd, target, false, ready)).ok);
    for (const [rt, sdk, reason] of [
      [[], [9], ".NET 8 runtime"],
      [[8], [7], ".NET SDK 8 or later"],
    ]) {
      const probe = async () => ({ path: "dotnet", rt, sdk });
      for (const guide of [false, true]) {
        const result = await runtime(cwd, target, guide, probe);
        assert(!result.ok && result.text.includes(reason));
        assert.equal(readPaths(cwd).runtime.ready, false);
      }
    }
  }
  savePaths(cwd, { packRoot: join(cwd, "stale") });
  const expected = paths(cwd, "check");
  assert(!expected.ok);
  for (const target of ["pack", "code", "tml"]) {
    const missing = async () => ({ path: "dotnet", rt: [], sdk: [] });
    assert.match(
      (await runtime(cwd, target, false, missing)).text,
      /\.NET 8 runtime/,
    );
    for (const guide of [false, true]) {
      assert.deepEqual(await runtime(cwd, target, guide, ready), expected);
      assert.equal(readPaths(cwd).runtime.ready, false);
    }
  }
  assert(paths(cwd, "set", { gameDir: cwd }, { steamRoots: [] }).ok);
  assert((await runtime(cwd, "tml", false, ready)).ok);
  assert.equal(readPaths(cwd).runtime.ready, true);
});

test("all targets require Terraria and only tml requires the loader", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "runtime-targets-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const game = join(cwd, "Terraria.exe");
  const loader = join(cwd, "tModLoader.dll");
  const ready = async () => ({ path: "dotnet", rt: [8], sdk: [8] });
  writeFileSync(game, "");
  assert(paths(cwd, "set", { gameDir: cwd }, { steamRoots: [] }).ok);
  for (const guide of [false, true]) {
    for (const target of ["pack", "code"])
      assert((await runtime(cwd, target, guide, ready)).ok);
    const missing = await runtime(cwd, "tml", guide, ready);
    assert(!missing.ok);
    assert.match(missing.text, /"missing":\["tModLoader"\]/);
  }
  writeFileSync(loader, "");
  assert(paths(cwd, "set", { tmlDir: cwd }, { steamRoots: [] }).ok);
  assert((await runtime(cwd, "tml", false, ready)).ok);
  rmSync(game);
  const expected = paths(cwd, "check");
  assert(!expected.ok);
  for (const target of ["pack", "code", "tml"]) {
    assert.deepEqual(await runtime(cwd, target, false, ready), expected);
    assert.equal(readPaths(cwd).runtime.ready, false);
  }
  writeFileSync(game, "");
  assert.equal(paths(cwd, "check").ok, false);
  assert(paths(cwd, "set", { gameDir: cwd }, { steamRoots: [] }).ok);
  assert((await runtime(cwd, "tml", false, ready)).ok);
});
