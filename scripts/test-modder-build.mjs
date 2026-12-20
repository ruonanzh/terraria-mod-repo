import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  symlinkSync,
  readFileSync,
  existsSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test(
  "independent builds, deployment, rollback and stale outputs",
  { skip: process.platform === "win32" },
  async (t) => {
    const cwd = realpathSync(mkdtempSync(join(tmpdir(), "Mint fixture ")));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    const hooks = registerHooks({
      load(url, ctx, next) {
        if (url.endsWith("/lib/runtime.ts")) {
          return {
            shortCircuit: true,
            format: "module",
            source: 'export const dotnetToolPathEnv = {}; export async function dotnetPath(cwd) { return cwd + "/sdk/dotnet" }',
          };
        }
        if (!url.endsWith("/modder-runtime.ts")) return next(url, ctx);
        return {
          shortCircuit: true,
          format: "module",
          source: `
 export function prepareModder(){throw Error("unexpected preparation")} export function modInstallDir(cwd){return cwd+"/branch/parent/library"}
 export function modderEnvironment(cwd){return {cwd,sourceDir:cwd,commit:"fixture",app:cwd,harmony:cwd}}`,
        };
      },
    });
    t.after(() => hooks.deregister());
    const { validate, verified } = await import("../.pi/lib/mod-artifacts.ts");
    const { install, verifiedInstallation } =
      await import("../.pi/lib/mod-installation.ts");
    const gameAssembly = join(cwd, "Terraria.exe");
    writeFileSync(gameAssembly, "fixture");
    writeFileSync(
      join(cwd, ".gamer-agent.local.json"),
      JSON.stringify({
        gameDir: cwd,
        gameBuild: "27049944",
        gameAssembly,
        modInstallDir: join(cwd, "library"),
      }),
    );
    for (const dir of ["src/Core", "macOS/Compiler", "macOS/Host"])
      mkdirSync(join(cwd, dir), { recursive: true });
    writeFileSync(
      join(cwd, "build-mac.sh"),
      `set -eu
test "\${PATH%%:*}" = "${cwd}/sdk"
test "$PWD" = "${cwd}"
test "$(dirname "$0")" != "$PWD"
test -d "$(dirname "$0")/macOS/Compiler"
while [ "$1" != --mod ]; do shift; done
src="$2"
test ! -e "$src/ignored.sh"
id=$(cat "$src/X.cs")
test "$id" != broken
dest="$(dirname "$0")/build/mac/TerrariaModder/mods/$id"
mkdir -p "$dest"
cp "$src/manifest.json" "$dest/"
cp "$src/X.cs" "$dest/X.dll"
`,
    );
    const create = (project, id) => {
      const mod = join(cwd, "your_mods", project),
        src = join(mod, "modder");
      mkdirSync(src, { recursive: true });
      writeFileSync(
        join(src, "manifest.json"),
        JSON.stringify({
          id,
          name: id,
          version: "1.0.0",
          author: "me",
          description: "test",
          entry_dll: "X.dll",
        }),
      );
      writeFileSync(join(src, "X.cs"), id);
      writeFileSync(join(src, "ignored.sh"), "exit 1");
      return mod;
    };
    const a = create("first", "a"),
      b = create("second", "b"),
      c = create("third", "a");
    const check = async (mod) => {
      const result = await validate(mod);
      assert.ok(result.ok, result.text);
    };
    mkdirSync(join(a, "modder", "assets"));
    writeFileSync(join(a, "modder", "assets", "stray.dll"), "external");
    await check(a);
    const { exportMod } = await import("../.pi/lib/mod-export.ts");
    const archive = await exportMod(a);
    assert.match(archive.zip, /a-1\.0\.0-/);
    const reserved = create("reserved", "con");
    await check(reserved);
    await assert.rejects(exportMod(reserved), /EXPORT_PATH/);
    assert.deepEqual(archive.files, [
      "a/README.txt",
      "a/X.dll",
      "a/manifest.json",
    ]);
    assert.ok(!existsSync(join(a, ".pi-mod.json")));
    mkdirSync(join(cwd, "other"));
    symlinkSync(join(cwd, "other"), join(cwd, "branch"));
    await assert.rejects(install(a, "install"), /LINK:/);
    assert.ok(!existsSync(join(cwd, "other", "parent")));
    rmSync(join(cwd, "branch"));
    await install(a, "install");
    await Promise.all([check(b), check(c)]);
    await install(b, "install");
    await assert.rejects(install(c, "install"), /Internal name taken/);
    const aa = await verifiedInstallation(a),
      bb = await verifiedInstallation(b);
    const receiptFile = join(a, ".pi-mod.json");
    const receipt = JSON.parse(readFileSync(receiptFile, "utf8"));
    assert.equal(receipt.commit, "fixture");
    assert.equal(receipt.platform, process.platform);
    assert.equal(receipt.build, "27049944");
    for (const change of [
      { commit: "previous" },
      { platform: "other" },
      { build: "previous" },
      { inputHash: "old" },
    ]) {
      writeFileSync(receiptFile, JSON.stringify({ ...receipt, ...change }));
      await assert.rejects(verifiedInstallation(a), /Receipt mismatch/);
    }
    writeFileSync(receiptFile, JSON.stringify(receipt));
    assert.equal(aa.root, join(cwd, "branch", "parent", "library", "first"));
    assert.deepEqual(aa.list, ["X.dll", "manifest.json"]);
    await assert.rejects(
      install(a, "install", {
        beforeReceipt() {
          throw Error("injected");
        },
      }),
      /injected/,
    );
    await verifiedInstallation(a);
    const validated = await verified(a);
    const state = join(a, "obj", "validation", "current.json");
    const original = JSON.parse(readFileSync(state, "utf8"));
    for (const change of [
      { commit: "stale" },
      { platform: "other" },
      { build: "other" },
    ]) {
      writeFileSync(state, JSON.stringify({ ...original, ...change }));
      await assert.rejects(verified(a));
    }
    writeFileSync(state, JSON.stringify(original));
    writeFileSync(join(validated.artifact, "X.dll"), "changed");
    await assert.rejects(exportMod(a), /Artifact changed/);
    await assert.rejects(verified(a), /Artifact changed/);
    writeFileSync(join(validated.artifact, "X.dll"), "a");
    const old = await verified(a);
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(validate(a, controller.signal), {
      name: "AbortError",
    });
    assert.ok(existsSync(old.artifact));
    await assert.rejects(verified(a));
    await check(a);
    writeFileSync(join(a, "modder", "X.cs"), "broken");
    assert.equal((await validate(a)).ok, false);
    writeFileSync(join(a, "modder", "X.cs"), "a");
    await assert.rejects(verified(a));
    assert.ok(existsSync(old.artifact));
    await install(a, "uninstall");
    assert.ok(!existsSync(aa.root));
    await verifiedInstallation(b);
    writeFileSync(join(bb.root, "X.dll"), "changed");
    await assert.rejects(install(b, "uninstall"), /Installed copy changed/);
    writeFileSync(join(bb.root, "X.dll"), "b");
    await install(b, "uninstall");
    assert.ok(!existsSync(bb.root));
  },
);
