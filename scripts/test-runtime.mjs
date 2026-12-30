import test from "node:test";
import assert from "node:assert/strict";
import { runtime } from "../.pi/lib/runtime.ts";
import { paths, readPaths, savePaths } from "../.pi/lib/game-paths.ts";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function desktopWorkspace(t) {
  const cwd = mkdtempSync(join(tmpdir(), "pack tools "));
  const previous = process.env;
  process.env = { ...previous, PATH: "" };
  t.after(() => {
    process.env = previous;
    rmSync(cwd, { recursive: true, force: true });
  });
  for (const tool of ["xnb-reader", "modder-compiler"]) {
    const dist = join("tools", tool, "dist");
    if (existsSync(dist)) cpSync(dist, join(cwd, dist), { recursive: true });
  }
  writeFileSync(join(cwd, "Terraria.exe"), "");
  assert(paths(cwd, "set", { gameDir: cwd }, { steamRoots: [] }).ok);
  return cwd;
}

test("both pack tools use Desktop without a compiler, PATH or a cached SDK", async (t) => {
  const cwd = desktopWorkspace(t);
  delete process.env.PI_DESKTOP_CSC;
  savePaths(cwd, { runtime: { dotnet: "stale", pack: { sdk: [8] } } });
  for (const guide of [false, true]) {
    const result = await runtime(cwd, "pack", guide);
    assert.equal(result.ok, true, result.text);
    assert.doesNotMatch(result.text, /SDK|NEXT:|1281930/i);
    assert.equal(readPaths(cwd).runtime.pack.ready, true);
  }
  const host = process.env.PI_DESKTOP_DOTNET;
  for (const broken of [undefined, "dotnet", join(cwd, "missing"), process.execPath]) {
    if (broken) process.env.PI_DESKTOP_DOTNET = broken;
    else delete process.env.PI_DESKTOP_DOTNET;
    const result = await runtime(cwd, "pack", true);
    assert(!result.ok);
    assert.match(result.text, /FAIL: .*\.NET runtime.*\nNEXT: .*Pi Desktop/);
    assert.doesNotMatch(result.text, /SDK|NuGet/);
    assert.equal(readPaths(cwd).runtime.pack.ready, false);
  }
  process.env.PI_DESKTOP_DOTNET = host;
  assert((await runtime(cwd, "pack", false)).ok);
});

test("check and repair distinguish workspace files from Desktop components", async (t) => {
  const cwd = desktopWorkspace(t);
  for (const [target, tool, name] of [
    ["pack", "xnb-reader", "reader.dll"],
    ["pack", "xnb-reader", "reader.runtimeconfig.json"],
    ["modder", "modder-compiler", "Build.dll"],
  ]) {
    const relative = join("tools", tool, "dist", name);
    const file = join(cwd, relative);
    for (const guide of [false, true]) {
      if (guide) writeFileSync(file, "corrupt");
      else rmSync(file, { force: true });
      const result = await runtime(cwd, target, guide);
      assert.equal(result.ok, false);
      assert.match(result.text, /FAIL: .*missing or invalid.*\nNEXT: Update the workspace/);
    }
    copyFileSync(relative, file);
  }
  delete process.env.PI_DESKTOP_CSC;
  for (const guide of [false, true]) {
    const result = await runtime(cwd, "modder", guide);
    assert.equal(result.ok, false);
    assert.match(result.text, /FAIL: .*Roslyn.*\nNEXT: .*Pi Desktop/);
  }
  assert((await runtime(cwd, "pack", false)).ok);
});

test("healthy tools still require a compatible game and fresh paths", async (t) => {
  const cwd = desktopWorkspace(t);
  const before = readPaths(cwd);
  const missing = await runtime(cwd, "modder", false);
  assert(!missing.ok);
  assert.match(missing.text, /MODDER_PLATFORM/);
  assert.deepEqual(readPaths(cwd), before);
  for (const change of [
    () => savePaths(cwd, { packRoot: join(cwd, "stale") }),
    () => rmSync(join(cwd, "Terraria.exe")),
  ]) {
    change();
    const expected = paths(cwd, "check");
    assert(!expected.ok);
    for (const target of ["pack", "modder"])
      for (const guide of [false, true])
        assert.deepEqual(await runtime(cwd, target, guide), expected);
    assert.equal(readPaths(cwd).runtime.pack.ready, false);
    writeFileSync(join(cwd, "Terraria.exe"), "");
    assert(paths(cwd, "set", { gameDir: cwd }, { steamRoots: [] }).ok);
    assert((await runtime(cwd, "pack", false)).ok);
  }
});

test("reject unsupported runtime before writing settings", async () => {
  await assert.rejects(
    runtime("unused", "tml", false),
    /INVALID_TARGET/,
  );
});

test("missing or incompatible macOS inputs never trigger source downloads", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "modder-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const { prepareModder } = await import("../.pi/lib/modder-runtime.ts");
  await assert.rejects(prepareModder(cwd), /MODDER_PLATFORM/);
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

const probeNames = [
  "api-probe.dll",
  "api-probe.deps.json",
  "api-probe.runtimeconfig.json",
  "ICSharpCode.Decompiler.dll",
];

function inspectionFixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "code runtime "));
  const original = process.env;
  process.env = { ...original };
  t.after(() => {
    process.env = original;
    rmSync(cwd, { recursive: true, force: true });
  });
  const probe = join(cwd, "tools/api-probe");
  const vendor = "vendor/csharp-game-inspector";
  mkdirSync(probe, { recursive: true });
  mkdirSync(join(cwd, vendor), { recursive: true });
  copyFileSync(vendor + "/revision.json", join(cwd, vendor, "revision.json"));
  for (const name of probeNames)
    copyFileSync(join("tools/api-probe", name), join(probe, name));
  writeFileSync(join(cwd, "Terraria.exe"), "");
  assert(paths(cwd, "set", { gameDir: cwd }, { steamRoots: [] }).ok);
  return cwd;
}

test(
  "inspection checks the runtime and exact probe type, never invokes an SDK",
  {
    skip: process.platform === "win32",
  },
  async (t) => {
    const cwd = inspectionFixture(t);
    const bin = join(cwd, "dotnet");
    process.env.PI_DESKTOP_DOTNET = bin;
    process.env.PATH = "";
    delete process.env.PI_DESKTOP_CSC;
    savePaths(cwd, {
      runtime: { dotnet: "saved compiler", pack: { ready: true } },
    });
    const fake = (major, type) =>
      writeFileSync(
        bin,
        `#!/bin/sh
echo "$1" >> calls
case "$1" in
  --list-runtimes) echo "Microsoft.NETCore.App ${major}.0.1 [root]" ;;
  */api-probe.dll) echo "TYPE  ${type}" ;;
  *) exit 1 ;;
esac
`,
        { mode: 0o755 },
      );
    for (const guide of [false, true]) {
      fake(9, "ApiProbe");
      assert.match(
        (await runtime(cwd, "code", guide)).text,
        /FAIL: Missing \.NET 10 runtime\.\nNEXT:/,
      );
      fake(10, "ApiProbe.Fake");
      assert.match(
        (await runtime(cwd, "code", guide)).text,
        /FAIL: .*probe.*\nNEXT:/,
      );
      fake(10, "ApiProbe");
      assert.match(
        (await runtime(cwd, "code", guide)).text,
        /^PASS: Code inspection is ready/,
      );
      assert.deepEqual(readPaths(cwd).runtime, {
        dotnet: "saved compiler",
        pack: { ready: true },
        code: { ready: true },
      });
    }
    assert.doesNotMatch(
      readFileSync(join(cwd, "calls"), "utf8"),
      /--version|build|restore/,
    );
    savePaths(cwd, { packRoot: join(cwd, "stale") });
    assert.deepEqual(await runtime(cwd, "code", false), paths(cwd, "check"));
    assert.equal(readPaths(cwd).runtime.code.ready, false);
    rmSync(join(cwd, "Terraria.exe"));
    assert.match(
      (await runtime(cwd, "code", true)).text,
      /Missing Terraria.exe/,
    );
  },
);

test("inspection detects corrupt probe files and recovers after repair", async (t) => {
  const cwd = inspectionFixture(t);
  const { runtimePath } = await import("../.pi/lib/probe.ts");
  if (!runtimePath()) return t.skip(".NET 10 runtime unavailable");
  for (const name of probeNames) {
    const path = join(cwd, "tools/api-probe", name);
    writeFileSync(path, "corrupt");
    const result = await runtime(cwd, "code", false);
    assert.equal(result.ok, false);
    assert.match(result.text, /FAIL: .*probe.*\nNEXT:/);
    assert.doesNotMatch(result.text, /SDK/);
    copyFileSync(join("tools/api-probe", name), path);
    assert.equal((await runtime(cwd, "code", true)).ok, true);
  }
});

test("inspector prioritizes the current absolute desktop host and finds compatible installed runtimes", async (t) => {
  const { runtimePath } = await import("../.pi/lib/probe.ts");
  const cwd = inspectionFixture(t);
  const bin = process.platform === "win32" ? "dotnet.exe" : "dotnet";
  const local = join(cwd, "installed");
  const old = join(cwd, "old");
  const desktop = join(cwd, "desktop");
  for (const [path, major] of [
    [local, 10],
    [old, 8],
    [desktop, 10],
  ]) {
    mkdirSync(join(path, "shared", "Microsoft.NETCore.App", major + ".0.1"), {
      recursive: true,
    });
    writeFileSync(join(path, bin), "");
  }
  process.env.PATH = [old, local].join(
    process.platform === "win32" ? ";" : ":",
  );
  process.env.PI_DESKTOP_DOTNET = join(desktop, bin);
  assert.equal(runtimePath(), join(desktop, bin));
  process.env.PI_DESKTOP_DOTNET = bin;
  assert.equal(runtimePath(), realpathSync(join(local, bin)));
  process.env.PI_DESKTOP_DOTNET = join(desktop, bin);
  rmSync(join(desktop, bin));
  assert.equal(runtimePath(), realpathSync(join(local, bin)));
});

test("text-only packs validate without Desktop and missing image tools return one remedy", async (t) => {
  const cwd = desktopWorkspace(t);
  const { validate } = await import("../.pi/lib/mod-artifacts.ts");
  const mod = join(cwd, "your_mods", "theme");
  cpSync("reference/example_mod/resource_pack", mod, { recursive: true });
  delete process.env.PI_DESKTOP_DOTNET;
  const language = await validate(mod);
  assert.equal(language.ok, true, language.text);
  const images = join(mod, "pack", "Content", "Images");
  mkdirSync(images, { recursive: true });
  copyFileSync("reference/example_mod/mint_blade/modder/assets/MintBlade.png", join(images, "Inventory_Back.png"));
  const pack = await validate(mod);
  assert(!pack.ok);
  assert.match(pack.text, /^FAIL: Pi Desktop cannot find .*\nNEXT:/);
  assert.equal(pack.text.match(/NEXT:/g)?.length, 1);
  assert.equal(pack.text.match(/FAIL:/g)?.length, 1);
});
