import test from "node:test";
import assert from "node:assert/strict";
import { assess, runtime } from "../.pi/lib/runtime.ts";
import { paths, readPaths, savePaths } from "../.pi/lib/game-paths.ts";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("direct builds require matching .NET runtime, vanilla has no tML dependency", () => {
  assert.equal(assess("pack", true, [8], [8]).ok, true);
  assert.equal(assess("modder", true, [9], [9]).ok, false);
  assert.equal(assess("modder", true, [8, 9], [9]).ok, true);
  assert.equal(assess("modder", true, [8], []).ok, false);
  assert.equal(assess("modder", true, [8], [8]).ok, false);
  assert.equal(assess("code", true, [8], []).ok, false);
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
  const checked = assess("modder", true, [8], [9]);
  assert.match(checked.text, /^FAIL:/);
  assert.match(checked.text, /NEXT:.*install_runtime/);
  const loader = assess("modder", true, [8], [9], true);
  assert.match(loader.text, /NET 9/);

  const sdk = assess("modder", true, [8], [7], true);
  assert.match(sdk.text, /SDK 8 or later/);
  assert.doesNotMatch(sdk.text, /1281930/);
  const runtime = assess("code", true, [9], [9], true);
  assert.match(runtime.text, /\.NET 8 runtime/);
  assert.doesNotMatch(runtime.text, /1281930/);
  assert.doesNotMatch(assess("pack", true, [8], [9], true).text, /NEXT:/);
});

for (const target of ["pack", "modder", "code"]) {
  test("setup guidance retains target=" + target, () => {
    const { text } = assess(target, false, [], [], true);
    assert.match(text, /^FAIL:.*\nNEXT:/);
    assert.ok(
      text.includes("check_runtime with target=" + target + " after setup"),
    );
    assert.match(text, /This tool did not install software/);
  });
}

test("all targets check .NET before reporting stale game paths", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "runtime-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(join(cwd, "Terraria.exe"), "");

  assert(paths(cwd, "set", { gameDir: cwd }, { steamRoots: [] }).ok);
  const ready = async () => ({ path: "dotnet", rt: [8], sdk: [9] });
  for (const target of ["pack", "code"]) {
    assert((await runtime(cwd, target, false, ready)).ok);
    for (const [rt, sdk, reason] of [
      [[], [9], ".NET 8 runtime"],
      [[8], [7], ".NET SDK 8 or later"],
    ]) {
      const probe = async () => ({ path: "dotnet", rt, sdk });
      for (const guide of [false, true]) {
        const result = await runtime(cwd, target, guide, probe);
        assert(!result.ok && result.text.includes(reason));
        assert.equal(readPaths(cwd).runtime[target].ready, false);
      }
    }
  }
  savePaths(cwd, { packRoot: join(cwd, "stale") });
  const expected = paths(cwd, "check");
  assert(!expected.ok);
  for (const target of ["pack", "code"]) {
    const missing = async () => ({ path: "dotnet", rt: [], sdk: [] });
    assert.match(
      (await runtime(cwd, target, false, missing)).text,
      /\.NET 8 runtime/,
    );
    for (const guide of [false, true]) {
      assert.deepEqual(await runtime(cwd, target, guide, ready), expected);
      assert.equal(readPaths(cwd).runtime[target].ready, false);
    }
  }
  assert(paths(cwd, "set", { gameDir: cwd }, { steamRoots: [] }).ok);
  assert((await runtime(cwd, "pack", false, ready)).ok);
  assert.equal(readPaths(cwd).runtime.pack.ready, true);
});

test("all targets require Terraria and only modder requires .NET 9", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "runtime-targets-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const game = join(cwd, "Terraria.exe");

  const ready = async () => ({ path: "dotnet", rt: [8], sdk: [8] });
  writeFileSync(game, "");
  assert(paths(cwd, "set", { gameDir: cwd }, { steamRoots: [] }).ok);
  for (const guide of [false, true]) {
    for (const target of ["pack", "code"])
      assert((await runtime(cwd, target, guide, ready)).ok);
    const missing = await runtime(cwd, "modder", guide, ready);
    assert(!missing.ok);
    assert.match(missing.text, /NET 9/);
  }

  rmSync(game);
  const expected = paths(cwd, "check");
  assert(!expected.ok);
  for (const target of ["pack", "code", "modder"]) {
    assert.deepEqual(await runtime(cwd, target, false, ready), expected);
    assert.equal(readPaths(cwd).runtime[target].ready, false);
  }
  writeFileSync(game, "");
  assert.equal(paths(cwd, "check").ok, false);
  assert(paths(cwd, "set", { gameDir: cwd }, { steamRoots: [] }).ok);
  assert((await runtime(cwd, "pack", false, ready)).ok);
});

test("reject unsupported runtime before writing settings", async () => {
  await assert.rejects(
    runtime("unused", "tml", false, () => {
      throw Error("probe");
    }),
    /INVALID_TARGET/,
  );
});

test("missing or incompatible macOS inputs never trigger source downloads", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "modder-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const { prepareModder } = await import("../.pi/lib/modder-runtime.ts");
  await assert.rejects(prepareModder(cwd, "dotnet"), /MODDER_PLATFORM/);
});

test("runtime and both fork references agree on a revision beyond the recipe-only failure", () => {
  const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
  const source = read(".pi/lib/modder-runtime.ts");
  const commit = source.match(/const commit = "([a-f0-9]{40})"/)?.[1];
  const archive = source.match(/const archiveSHA =\s*"([a-f0-9]{64})"/)?.[1];
  assert.ok(commit && archive);
  assert.notEqual(commit, "4717e96138b435ae0f49074d83f49968fe3df529");
  assert.notEqual(archive, "9a6ec280187b8cf18e53a89f880c6ebfc7d194d433e09c3ca6b78899f85ddb5a");
  for (const file of ["docs/modder.md", "THIRD_PARTY_LICENSES.md"]) {
    const link = read(file).match(/https:\/\/github\.com\/ruonanzh\/terraria-modder\/tree\/([a-f0-9]+)\)/);
    assert.equal(link?.[1], commit, file);
  }
});
