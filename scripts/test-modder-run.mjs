import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { matchesLoad } from "../.pi/lib/modder-run.ts";

test("MintPing sample resets and releases its overlay", () => {
  const root = "reference/example_mod/mint_ping/modder/";
  assert.equal(
    JSON.parse(readFileSync(root + "manifest.json")).id,
    "mint-ping",
  );
  const code = readFileSync(root + "MintPing.cs", "utf8");
  for (const token of [
    "FrameEvents.OnUIOverlay += Draw",
    "FrameEvents.OnUIOverlay -= Draw",
    "Main.playerInventory",
    "ItemID.DirtBlock",
    "inWorld = false",
  ])
    assert.ok(code.includes(token));
});

test("exact session evidence requires ID, version, state and Core", () => {
  const mods = [{ id: "mint-ping", version: "1.1.0", name: "MintPing" }];
  const host = "MINT_MOD mint-ping 1.1.0 Loaded\nMINT_END\n";
  const core =
    "Loaded: MintPing v1.1.0\n=== Loaded 1 mod(s), 0 dependency error(s), 0 load error(s) ===";
  assert.ok(matchesLoad(mods, host, core));
  for (const text of [
    "MINT_END",
    host.replace("mint-ping", "other"),
    host.replace("Loaded", "Disabled"),
    host.replace("1.1", "1.2"),
    host + host,
  ])
    assert.ok(!matchesLoad(mods, text, core));
  assert.ok(!matchesLoad(mods, host, ""));
});

import { labPaths } from "../.pi/lib/modder-run.ts";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("lab rejects foreign saves, links and live lock", (t) => {
  const home = mkdtempSync(join(tmpdir(), "modder-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const { data } = labPaths(home);
  const lab = join(data, ".mintlab");
  mkdirSync(lab, { recursive: true });
  assert.throws(() => labPaths(home), /INVALID_LAB/);
  writeFileSync(join(lab, "version"), "1\n");
  labPaths(home);
  writeFileSync(join(lab, "running"), String(process.pid));
  assert.throws(() => labPaths(home), /LAB_BUSY/);
  rmSync(join(lab, "running"));
  symlinkSync(home, join(lab, "redirect"), "junction");
  assert.throws(() => labPaths(home), /INVALID_LAB/);
});

test("empty selection still requires a fresh zero count", () => {
  assert.ok(
    matchesLoad(
      [],
      "MINT_END\n",
      "=== Loaded 0 mod(s), 0 dependency error(s), 0 load error(s) ===",
    ),
  );
  assert.ok(!matchesLoad([], "MINT_END\n", ""));
});

import { registerHooks } from "node:module";
import { launch, report } from "../.pi/lib/modder-run.ts";

test(
  "isolated launcher ignores stale filters and previous session logs",
  { skip: process.platform !== "darwin" || process.arch !== "arm64" },
  async (t) => {
    const home = mkdtempSync(join(tmpdir(), "run fixture "));
    const original = process.env.HOME;
    process.env.HOME = home;
    const hooks = registerHooks({
      resolve(s, c, next) {
        return [
          "./modder-runtime.ts",
          "./mod-artifacts.ts",
          "./mod-installation.ts",
        ].includes(s)
          ? { shortCircuit: true, url: new URL(s, "file:///fixture/").href }
          : next(s, c);
      },
      load(url, ctx, next) {
        const modules = {
          "modder-runtime.ts":
            'export function modderEnvironment(cwd){return {sourceDir:cwd,commit:"test",app:cwd}}',
          "mod-artifacts.ts":
            'export function verified(artifact){return {kind:"modder",artifact,name:"mint-ping",artifactHash:"hash"}} export function treeHash(){return "hash"}',
          "mod-installation.ts":
            'export function verifiedInstallation(){throw Error("stale")}',
        };
        const source = modules[url.split("/").pop()];
        return source
          ? { shortCircuit: true, format: "module", source }
          : next(url, ctx);
      },
    });
    t.after(() => {
      hooks.deregister();
      process.env.HOME = original;
      rmSync(home, { recursive: true, force: true });
    });
    const build = join(home, "build/mac"),
      mod = join(home, "mod");
    mkdirSync(join(build, "TerrariaModder/core"), { recursive: true });
    mkdirSync(mod);
    writeFileSync(
      join(mod, "manifest.json"),
      JSON.stringify({ name: "MintPing", version: "1.1.0" }),
    );
    writeFileSync(join(build, "MintLab.exe"), "fixture");
    writeFileSync(
      join(build, "TerrariaModder/core/enabled-mods.client.json"),
      '["old"]',
    );
    writeFileSync(
      join(home, "run-mac.sh"),
      `set -eu
test "$5" = --build-dir
test "$7" = --mode && test "$8" = test
test "$4" = "$(dirname "$6")/data" || test -f "$4/reused"
mkdir -p "$4/.mintlab"
echo 1 > "$4/.mintlab/version"
echo "$4" > "$6/data-path"
cd "$6"
grep -q mint-ping TerrariaModder/core/enabled-mods.client.json || exit 0
test -d TerrariaModder/mods/mint-ping
printf 'MINT_MOD mint-ping 1.1.0 Loaded\\nMINT_END\\n' >logs/host.fixture
printf 'Loaded: MintPing v1.1.0\\n=== Loaded 1 mod(s), 0 dependency error(s), 0 load error(s) ===' >logs/terrariamodder.log`,
    );
    async function finish(projects, reuse) {
      let r = await launch(home, projects, "validated", reuse);
      for (let i = 0; i < 100 && r.process === "running"; i++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        r = await report(r.id);
      }
      assert.equal(r.process, "exited");
      return r;
    }
    const first = await finish([mod]);
    assert.ok(first.loaded, first.logs);
    const empty = await finish([]);
    assert.equal(empty.loaded, false);
    const path = (id) => join(home, ".gamer-agent-pi/terraria-modder/runs", id);
    const data = join(path(first.id), "data");
    writeFileSync(join(data, "reused"), "");
    const again = await finish([mod], first.id);
    assert.equal(
      readFileSync(join(path(again.id), "build/data-path"), "utf8").trim(),
      data,
    );
    await assert.rejects(
      launch(home, [], "validated", "../player"),
      /UNKNOWN_RUN/,
    );
    assert.ok((await report(first.id)).loaded);
    await assert.rejects(launch(home, [mod], "installed"), /stale/);
    await assert.rejects(launch(home, [mod, mod], "validated"), /INVALID_SET/);
  },
);

test("run_mod accepts only the selected set or a run ID", async () => {
  const { default: register } = await import("../.pi/extensions/run-mod.ts");
  let tool;
  register({
    registerTool(value) {
      tool = value;
    },
  });

  assert.match(tool.description, /graphical client/i);
  assert.match(tool.promptGuidelines.join(" "), /Headless approval does not authorize a client launch/i);
  for (const p of [
    { action: "start", source: "installed" },
    { action: "status", runId: "../logs" },
    { action: "stop" },
    { action: "start", source: "validated", modDirs: [], host: "command" },
    { action: "logs", modDirs: [] },
  ]) {
    await assert.rejects(
      tool.execute("call", p, undefined, undefined, { cwd: process.cwd() }),
      /INVALID_RUN/,
    );
  }
});
