import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { inspect } from "../.pi/lib/decompile.ts";
import { dotnetPath, dotnetToolPathEnv } from "../.pi/lib/runtime.ts";

// Single-assembly adaptation of Duckov scripts/test-api-references.mjs.
test("static references distinguish access, overloads and generated methods", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "terraria-refs-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(
    join(dir, "Sample.csproj"),
    '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net8.0</TargetFramework></PropertyGroup></Project>',
  );
  await writeFile(
    join(dir, "Sample.cs"),
    `
    using System;
    using System.Threading.Tasks;
    namespace Sample;
    public class Box<T> { public class Nested { public static U Echo<U>(U value) => value; } }
    public class Target {
      public int Counter, Unused;
      public int Level {get;set;}
      public static void Run(int arg) {}
      public static void Run(string arg) {}
    }
    public class Consumer {
      public string NestedUse() => Box<int>.Nested.Echo("test");
      public void Twice(Target t) { t.Counter = 1; t.Counter = 2; }
      public int Read(Target t) => t.Counter;
      public ref int ByRef(Target t) => ref t.Counter;
      public void Calls() { Target.Run(10); Target.Run("hello"); }
      public Action<int> Capture() => Target.Run;
      public Target Make() => new Target();
      public int Change(Target t) => ++t.Level;
      public System.Collections.Generic.IEnumerable<int> Iterate(Target t) { yield return t.Counter; }
      public async Task Later(Target t) { await Task.Yield(); t.Counter = 3; }
    }`,
  );
  await promisify(execFile)(
    await dotnetPath(),
    ["build", dir, "-c", "Release", "-p:NuGetAudit=false"],
    { cwd: dir, env: { ...process.env, ...dotnetToolPathEnv } },
  );
  const file = join(dir, "Terraria.exe");
  await copyFile(join(dir, "bin/Release/net8.0/Sample.dll"), file);
  const refs = (member, access = "all", target = "Sample.Target") =>
    inspect(
      process.cwd(),
      file,
      "fixture",
      { source: "vanilla", action: "references", target, member, access },
      false,
    );
  const writes = await refs("Counter", "write");
  assert.match(writes, /groups_returned=2, sites_returned=3/);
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
  assert.deepEqual(await refs("Missing"), { missingReference: true });
  await assert.rejects(refs("Counter", "call"), /INVALID_ARGUMENT/);
});
