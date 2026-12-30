import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import register from "../.pi/extensions/inspect-game-api.ts";
import { probeFiles } from "../vendor/csharp-game-inspector/lib/probe.ts";
import { desktopDotnet, desktopEnv, desktopCsc } from "../.pi/lib/desktop-dotnet.ts";

// Single-assembly adaptation of Duckov scripts/test-api-references.mjs.
test("static references distinguish access, overloads and generated methods", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "terraria-refs-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(
    join(dir, "Sample.cs"),
    `
    using System;
    using System.Threading.Tasks;
    namespace Sample;
    public class Box<T> { public class Nested { public static U Echo<U>(U value) => value; } }
    public class Target {
      public int Counter, Unused, Repeated;
      public int Level {get;set;}
      public static void Run(int arg) {}
      public static void Run(string arg) {}
    }
    public class Child : Target {}
    public class Consumer {
      public string NestedUse() => Box<int>.Nested.Echo("test");
      public void Twice(Target t) { t.Counter = 1; t.Counter = 2; }
      public int Read(Target t) => t.Counter;
      public void Burst(Target t) { ${"t.Repeated++;".repeat(6800)} }
      public ref int ByRef(Target t) => ref t.Counter;
      public void Calls() { Target.Run(10); Target.Run("hello"); }
      public Action<int> Capture() => Target.Run;
      public Target Make() => new Target();
      public int Change(Target t) => ++t.Level;
      public System.Collections.Generic.IEnumerable<int> Iterate(Target t) { yield return t.Counter; }
      public async Task Later(Target t) { await Task.Yield(); t.Counter = 3; }
    }`,
  );
  // Build the test assembly as in Pi Desktop's offline compilation check.
  const dotnet = desktopDotnet();
  const run = (args) => promisify(execFile)(dotnet, args, {
    cwd: dir, env: desktopEnv(dotnet), windowsHide: true,
  });
  const list = await run(["--list-runtimes"]);
  const [, version, root] = list.stdout.match(/^Microsoft\.NETCore\.App (10\.[\d.]+) \[(.+)\]$/m);
  const file = join(dir, "Terraria.exe");
  await run([
    desktopCsc(), "-noconfig", "-nologo", "-nostdlib+", "-target:library", "-optimize+",
    "-r:" + join(root, version, "System.Private.CoreLib.dll"),
    "-r:" + join(root, version, "System.Runtime.dll"),
    "-out:" + file, "Sample.cs",
  ]);
  for (const path of [
    "vendor/csharp-game-inspector/revision.json",
    ...probeFiles.map((f) => "tools/api-probe/" + f),
  ])
    await cp(path, join(dir, path));
  await writeFile(
    join(dir, ".gamer-agent.local.json"),
    JSON.stringify({ gameDir: dir, gameAssembly: file }),
  );
  let tool;
  register({
    registerTool(t) {
      tool = t;
    },
  });
  const query = (q) =>
    tool.execute("test", q, undefined, undefined, { cwd: dir });
  const refs = async (member, access = "all", target = "Sample.Target") =>
    (await query({ action: "references", target, member, access })).content[0]
      .text;
  const derived = await query({ action: "derived", target: "Sample.Target" });
  assert.match(derived.content[0].text, /Sample.Child/);
  const callees = await query({
    action: "callees",
    target: "Sample.Consumer",
    member: "Calls",
  });
  assert.equal(callees.structuredContent.rows.length, 2);
  const offsets = new Set();
  for (let offset = 0; offset !== null;) {
    const page = await query({
      action: "references",
      target: "Sample.Target",
      member: "Repeated",
      access: "read",
      offset,
    });
    assert.ok(Buffer.byteLength(page.content[0].text) <= 49152);
    const { page: p, rows } = page.structuredContent;
    assert.equal(p.total, 1);
    assert.equal(p.offset, offset);
    assert.equal(rows[0].fragment.total, 6800);
    assert.equal(p.sites_returned, rows[0].ilOffsets.length);
    for (const pos of rows[0].ilOffsets) offsets.add(pos);
    assert.ok(p.next_offset === null || p.next_offset > offset);
    offset = p.next_offset;
  }
  assert.equal(offsets.size, 6800);
  const writes = await refs("Counter", "write");
  assert.match(writes, /"returned":2,.*"sites_returned":3/);
  assert.match(writes, /WRITE .*Twice.*count=2.*IL_\w+,IL_\w+/);
  assert.match(writes, /WRITE .*Later/);
  assert.match(await refs("Counter", "read"), /READ .*Iterate/);
  assert.match(await refs("Counter", "address"), /ADDRESS .*ByRef/);
  const calls = await refs("Run", "call");
  assert.equal(calls.match(/^CALL .*Consumer\.Calls/gm)?.length, 2);
  assert.match(await refs("Run", "method_ref"), /METHOD_REF .*Capture/);
  assert.match(await refs(".ctor", "call"), /NEW .*Make/);
  assert.match(await refs("Level", "read"), /READ .*Change/);
  assert.match(await refs("Level", "write"), /WRITE .*Change/);
  assert.match(
    await refs("Echo", "call", "Sample.Box<T>.Nested"),
    /CALL .*NestedUse/,
  );
  assert.match(await refs("Unused"), /Zero static references/);
  assert.match(await refs("Missing"), /^WARN:/);
  await assert.rejects(refs("Counter", "call"), /INVALID_ARGS/);
});
