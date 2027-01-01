import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createHash } from "node:crypto";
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
  "SDK-free independent builds, deployment, rollback and stale outputs",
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
            source:
              'export const dotnetToolPathEnv = {}; export function dotnetPath() { throw Error("Unexpected SDK lookup") }',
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
    const { validate, verified, treeHash } =
      await import("../.pi/lib/mod-artifacts.ts");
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
    writeFileSync(join(cwd, "build-mac.sh"), "exit 1");
    const dotnet = join(cwd, "desktop dotnet");
    const roslyn = join(cwd, "Roslyn");
    mkdirSync(roslyn);
    for (const file of [
      "csc.dll",
      "csc.runtimeconfig.json",
      "csc.deps.json",
      "Microsoft.CodeAnalysis.dll",
      "Microsoft.CodeAnalysis.CSharp.dll",
    ])
      writeFileSync(join(roslyn, file), "fixture");
    const previous = process.env;
    process.env = {
      ...previous,
      PI_DESKTOP_DOTNET: dotnet,
      PI_DESKTOP_CSC: join(roslyn, "csc.dll"),
    };
    t.after(() => {
      process.env = previous;
    });
    const helper = join(cwd, "tools/modder-compiler/dist");
    mkdirSync(helper, { recursive: true });
    writeFileSync(join(helper, "Build.dll"), "fixture");
    writeFileSync(
      join(helper, "sha256.json"),
      JSON.stringify({
        "Build.dll": createHash("sha256").update("fixture").digest("hex"),
      }),
    );
    writeFileSync(
      dotnet,
      `#!/bin/bash
set -eu
test -z "$PATH"
test "$PWD" = "${cwd}"
test "$1" = exec
test "$3" = "${roslyn}/csc.runtimeconfig.json"
test "$5" = "${roslyn}/csc.deps.json"
test "$6" = "${helper}/Build.dll"
shift 6
work="$1"
test -d "$work/src/Core"
test -d "$work/macOS/Host"
test "$2" = --app
test "$3" = "${cwd}"
test "$4" = --harmony
test "$5" = "${cwd}"
test "$work" != "$PWD"
test "$6" = --mod
src="$7"
test ! -e "$src/ignored.sh"
id=$(<"$src/X.cs")
test "$id" != broken
dest="$work/build/mac/TerrariaModder/mods/$id"
/bin/mkdir -p "$dest"
/bin/cp "$src/manifest.json" "$dest/"
/bin/cp "$src/X.cs" "$dest/X.dll"
`,
      { mode: 0o755 },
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
    mkdirSync(join(cwd, "other"));
    symlinkSync(join(cwd, "other"), join(cwd, "branch"));
    await assert.rejects(install(a), /LINK:/);
    assert.ok(!existsSync(join(cwd, "other", "parent")));
    rmSync(join(cwd, "branch"));
    await install(a);
    await Promise.all([check(b), check(c)]);
    await install(b);
    await assert.rejects(install(c), /Internal name taken/);
    const aa = await verifiedInstallation(a),
      bb = await verifiedInstallation(b);
    const receiptFile = join(a, ".pi-mod.json");
    const receipt = JSON.parse(readFileSync(receiptFile, "utf8"));
    assert.equal(receipt.installedDir, "first");
    // A legacy receipt can refer to a previous build of the same package.
    writeFileSync(
      receiptFile,
      JSON.stringify({
        ...receipt,
        commit: "previous",
        platform: "other",
        build: "previous",
        inputHash: "old",
        loaderHash: "old",
      }),
    );
    await verifiedInstallation(a);
    await t.test(
      "a code mod update removes files outside the validated build",
      async (t) => {
        const extra = join(bb.root, ".DS_Store");
        t.after(() => rmSync(extra, { force: true }));
        writeFileSync(extra, "metadata");
        await install(b);
        assert.ok(!existsSync(extra));
        assert.equal((await verifiedInstallation(b)).root, bb.root);
      },
    );
    await t.test(
      "an upgrade replaces the entry DLL from a legacy installation",
      async () => {
        const file = join(aa.root, "manifest.json");
        const previous = join(aa.root, "Previous.dll");
        const meta = JSON.parse(readFileSync(file, "utf8"));
        writeFileSync(
          file,
          JSON.stringify({ ...meta, entry_dll: "Previous.dll" }),
        );
        rmSync(join(aa.root, "X.dll"));
        writeFileSync(previous, "previous");
        const legacy = JSON.parse(readFileSync(receiptFile, "utf8"));
        legacy.files = ["Previous.dll", "manifest.json"];
        legacy.hash = treeHash(aa.root);
        writeFileSync(receiptFile, JSON.stringify(legacy));
        await install(a);
        assert(!existsSync(previous));
        assert.equal((await verifiedInstallation(a)).root, aa.root);
      },
    );
    writeFileSync(receiptFile, JSON.stringify({ ...receipt, name: "b" }));
    await assert.rejects(verifiedInstallation(a));
    writeFileSync(receiptFile, JSON.stringify(receipt));
    assert.equal(aa.root, join(cwd, "branch", "parent", "library", "first"));
    assert.deepEqual(aa.list, ["X.dll", "manifest.json"]);
    await assert.rejects(
      install(a, {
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
    const library = join(cwd, "branch", "parent", "library");
    for (const [project, suffix] of [
      ["garden", "_pimod"],
      ["castle", "_pimod1"],
    ]) {
      await t.test(
        "code mod install and update in " + project + suffix,
        async () => {
          const mod = create(project, project);
          const occupied = [join(library, project)];
          if (suffix === "_pimod1")
            occupied.push(join(library, project + "_pimod"));
          for (const path of occupied) {
            mkdirSync(path);
            writeFileSync(join(path, "owner"), "other");
          }
          await check(mod);
          await install(
            mod,
            process.platform === "darwin" ? { target: "modder" } : {},
          );
          const dest = join(library, project + suffix);
          assert.equal((await verifiedInstallation(mod)).root, dest);
          for (const path of occupied)
            assert.equal(readFileSync(join(path, "owner"), "utf8"), "other");
          rmSync(occupied[0], { recursive: true });
          writeFileSync(join(dest, "X.dll"), "changed");
          await assert.rejects(verifiedInstallation(mod));
          await install(mod);
          assert.equal((await verifiedInstallation(mod)).root, dest);
          assert.equal(readFileSync(join(dest, "X.dll"), "utf8"), project);
          assert(!existsSync(occupied[0]));
          rmSync(dest, { recursive: true });
          await install(mod);
          assert.equal((await verifiedInstallation(mod)).root, dest);
        },
      );
    }
    await t.test(
      "a different installed mod may declare dependencies",
      async () => {
        const neighbor = join(library, "neighbor");
        mkdirSync(neighbor);
        const entry = JSON.parse(
          readFileSync(join(bb.root, "manifest.json"), "utf8"),
        );
        writeFileSync(
          join(neighbor, "manifest.json"),
          JSON.stringify({
            ...entry,
            id: "neighbor",
            dependencies: ["b"],
          }),
        );
        writeFileSync(join(neighbor, "X.dll"), "neighbor");
        await install(b);
        await verifiedInstallation(b);
        assert.equal(readFileSync(join(neighbor, "X.dll"), "utf8"), "neighbor");
      },
    );
  },
);
