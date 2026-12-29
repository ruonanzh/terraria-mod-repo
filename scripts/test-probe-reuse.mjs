import assert from "node:assert/strict";
import test from "node:test";
import { channel } from "node:diagnostics_channel";
import { registerHooks } from "node:module";
import { mkdir, mkdtemp, cp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { probeFiles } from "../vendor/csharp-game-inspector/lib/probe.ts";

// Replace only the macOS runtime discovery. Both tools run against a real
// managed binary and the fork route must read actual source files directly.
test("registered Core inspection uses the shipped probe and pinned source without building or dumping", async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), "terraria-fork-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  for (const name of [
    "vendor/csharp-game-inspector/revision.json",
    ...probeFiles.map((f) => "tools/api-probe/" + f),
  ])
    await cp(name, join(cwd, name));
  const sourceDir = join(cwd, "fork");
  const coreDll = join(sourceDir, "build/TerrariaModder.Core.dll");
  await cp(join(cwd, "tools/api-probe/api-probe.dll"), coreDll);
  await mkdir(join(sourceDir, "src"));
  const path = join(sourceDir, "src/ModContext.cs");
  await writeFile(path, "before\nRegisterRecipe()\nafter");
  const mock =
    "export function modderEnvironment(){return " +
    JSON.stringify({ sourceDir, coreDll, commit: "fixture" }) +
    "}";
  const hooks = registerHooks({
    resolve(id, ctx, next) {
      if (id !== "./modder-runtime.ts") return next(id, ctx);
      return {
        shortCircuit: true,
        url: "data:text/javascript," + encodeURIComponent(mock),
      };
    },
  });
  const tools = {};
  try {
    for (const name of ["api", "code"]) {
      const { default: register } = await import(
        "../.pi/extensions/inspect-game-" + name + ".ts"
      );
      register({ registerTool: (t) => (tools[name] = t) });
    }
  } finally {
    hooks.deregister();
  }
  const run = (name, args) =>
    tools[name].execute(
      "test",
      { source: "modder", ...args },
      undefined,
      undefined,
      { cwd },
    );
  const track = channel("child_process");
  const starts = [];
  const monitor = ({ process: child }) =>
    child.once("spawn", () => starts.push(child.spawnargs));
  track.subscribe(monitor);
  t.after(() => track.unsubscribe(monitor));
  const status = await run("code", { action: "status" });
  assert.equal(status.structuredContent.path, join(sourceDir, "src"));
  const result = await run("code", {
    action: "search",
    target: "RegisterRecipe(",
    context: 1,
  });
  assert.deepEqual(result.structuredContent.rows, [
    { path, line: 2, text: "RegisterRecipe()" },
  ]);
  assert.equal(result.details.build, "fixture");
  assert.equal(starts.length, 0);
  for (const q of [
    { action: "search", target: "ApiProbe" },
    { action: "members", target: "ApiProbe" },
    { action: "strings", limit: 2 },
    { action: "decompile", target: "ApiProbe", member: "Main" },
    { action: "il", target: "ApiProbe", member: "Main" },
  ]) {
    const r = await run("api", q);
    assert.equal(
      r.structuredContent.status,
      "PASS",
      r.content[0].text.slice(0, 120),
    );
    assert.equal(r.details.source, "modder");
    assert.equal(r.details.build, "fixture");
    assert.ok(r.structuredContent.page.returned > 0);
  }
  assert.equal(starts.length, 5);
  for (const args of starts) {
    assert.equal(args[args.indexOf("--dll") + 1], coreDll);
    assert.equal(args[1], join(cwd, "tools/api-probe/api-probe.dll"));
  }
  await writeFile(join(cwd, "tools/api-probe/api-probe.dll"), "damaged");
  assert.equal(
    (await run("api", { action: "search" })).structuredContent.reason,
    "PROBE_INVALID",
  );
  assert.equal(
    (await run("code", { action: "status" })).structuredContent.status,
    "PASS",
  );
  assert.equal(starts.length, 5);
});
