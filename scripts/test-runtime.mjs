import test from "node:test";
import assert from "node:assert/strict";
import { assess, runtime } from "../.pi/lib/runtime.ts";
import { paths, readPaths, savePaths } from "../.pi/lib/game-paths.ts";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("direct builds require matching .NET runtime, vanilla has no tML dependency", () => {
  assert.equal(assess("pack", true, [8], [8]).ok, true);
  for (const v of [8, 9, 10, 11])
    assert.equal(assess("modder", true, [v], [v]).ok, true);
  assert.equal(assess("modder", true, [8, 9], [9]).ok, true);
  assert.equal(assess("modder", true, [8], []).ok, false);
  assert.equal(assess("modder", true, [7], [7]).ok, false);
  assert.equal(assess("code", true, [8], []).ok, false);
});

test("skip unselected SDKs, mismatched runtimes and failed builds", async () => {
  const { probeDotnet } = await import("../.pi/lib/runtime.ts");
  const result = await probeDotnet(
    ["pinned", "new", "broken", "complete"],
    async (bin, arg) => {
      if (arg === "--list-runtimes")
        return (
          "Microsoft.NETCore.App " + (bin === "new" ? 8 : 10) + ".0.1 [root]"
        );
      if (arg === "--version") return bin === "pinned" ? "" : "10.0.100";
      return "10.0.100 [root]";
    },
    async (path, major) => {
      assert.equal(major, 10);
      assert.ok(["broken", "complete"].includes(path));
      return path === "complete";
    },
  );
  assert.equal(result.path, "complete");
  assert.deepEqual(result.rt, [10]);
  assert.deepEqual(result.sdk, [10]);
});

// AOTA runtime readiness contract, adapted for instruction-only setup.
test("only missing prerequisites produce installation instructions", () => {
  const checked = assess("modder", true, [8], [9]);
  assert.match(checked.text, /^FAIL:/);
  assert.match(checked.text, /NEXT:.*install_runtime/);
  const loader = assess("modder", true, [8], [9], true);
  assert.match(loader.text, /10 SDK .*LTS/);

  const sdk = assess("modder", true, [8], [7], true);
  assert.match(sdk.text, /SDK 8 or later/);
  assert.doesNotMatch(sdk.text, /1281930/);
  const runtime = assess("code", true, [9], [9], true);
  assert.match(runtime.text, /^PASS:/);
  assert.doesNotMatch(runtime.text, /1281930/);
  assert.doesNotMatch(assess("pack", true, [9], [9], true).text, /NEXT:/);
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
  const ready = async () => ({ path: "dotnet", rt: [9], sdk: [9] });
  for (const target of ["pack", "code"]) {
    assert((await runtime(cwd, target, false, ready)).ok);
    for (const [rt, sdk, reason] of [
      [[], [9], ".NET SDK 8 or later"],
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
      /SDK 8 or later/,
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

test("all targets require Terraria and SDK 8 reaches modder checks", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "runtime-targets-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const game = join(cwd, "Terraria.exe");

  const ready = async () => ({ path: "dotnet", rt: [8], sdk: [8] });
  writeFileSync(game, "");
  assert(paths(cwd, "set", { gameDir: cwd }, { steamRoots: [] }).ok);
  for (const guide of [false, true]) {
    for (const target of ["pack", "code"])
      assert((await runtime(cwd, target, guide, ready)).ok);
    const before = readPaths(cwd);
    const missing = await runtime(cwd, "modder", guide, ready);
    if(!guide) assert.deepEqual(readPaths(cwd),before);
    assert(!missing.ok);
    assert.match(missing.text, /MODDER_PLATFORM/);
  }

  rmSync(game);
  const expected = paths(cwd, "check");
  assert(!expected.ok);
  for (const target of ["pack", "code", "modder"]) {
    const before = readPaths(cwd);
    assert.deepEqual(await runtime(cwd, target, false, ready), expected);
    if (target === "modder") assert.deepEqual(readPaths(cwd),before);
    else assert.equal(readPaths(cwd).runtime[target].ready, false);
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

test("modder builds select the current SDK independently of cached fork metadata", () => {
  const read = (name) => readFileSync(new URL("../.pi/lib/" + name, import.meta.url), "utf8");
  assert.doesNotMatch(read("modder-runtime.ts"), /\{ dotnet, signature/);
  assert.match(read("modder-build.ts"), /await dotnetPath\(env.cwd\)/);
});

test("runtime rejects broken compilers and launchers before choosing a later PATH entry", {
  skip: process.platform === "win32",
}, async (t) => {
  const { mkdirSync } = await import("node:fs");
  const { dotnetPath } = await import("../.pi/lib/runtime.ts");
  const cwd = mkdtempSync(join(tmpdir(), "sdk-path-"));
  const original = process.env.PATH;
  t.after(() => {
    process.env.PATH = original;
    rmSync(cwd, { recursive: true, force: true });
  });
  writeFileSync(join(cwd, "Terraria.exe"), "");
  assert(paths(cwd, "set", { gameDir: cwd }, { steamRoots: [] }).ok);
  const dirs = ["compile", "launch", "working"].map((name) => {
    const dir = join(cwd, name);
    mkdirSync(dir);
    writeFileSync(join(dir, "dotnet"), `#!/bin/sh
case "$1" in
  --version) echo 10.0.101 ;;
  --list-runtimes) echo "Microsoft.NETCore.App 10.0.1 [root]" ;;
  build) /bin/cp "$2" selected.csproj; test "${name}" != compile ;;
  */probe.dll) test "${name}" != launch && echo ok ;;
  *) exit 1 ;;
esac
`, {mode: 0o755});
    return dir;
  });
  process.env.PATH = dirs.join(":");
  for (const target of ["modder", "pack", "code"]) {
    const result = await runtime(cwd, target, false);
    if (target === "modder") assert.match(result.text, /MODDER_PLATFORM/);
    else assert(result.ok);
    const project = readFileSync(join(cwd, "selected.csproj"), "utf8");
    assert.match(project, target === "modder" ? /net10\.0/ : /net8\.0/);
    assert.match(project, /<RollForward>Major</);
    assert.match(project, /<UseAppHost>false</);
  }
  const expected = join(dirs[2], "dotnet");
  assert.equal(readPaths(cwd).runtime.code.dotnet, expected);
  assert.equal(await dotnetPath(cwd), expected);
  const worker = await import("../.pi/lib/runtime.ts?worker");
  assert.equal(await worker.dotnetPath(cwd), expected);
  rmSync(expected);
  assert.notEqual(await worker.dotnetPath(cwd), expected);
});
