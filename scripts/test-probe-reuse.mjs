import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { channel } from "node:diagnostics_channel";
import { appendFile, cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { inspect } from "../.pi/lib/decompile.ts";

const project = (cwd) => join(cwd, "tools/api-probe");
const search = (cwd) =>
  inspect(
    cwd,
    join(project(cwd), "lib/System.Collections.Immutable.dll"),
    "fixture",
    { source: "vanilla", action: "search", target: "ImmutableArray" },
    false,
  );

let builds = 0;
const children = channel("child_process");
const track = ({ process: child }) => {
  child.once("spawn", () => {
    if (child.spawnargs[1] === "build") builds++;
  });
};

if (process.argv[2] === "--reuse") {
  children.subscribe(track);
  await search(process.argv[3]);
  assert.equal(builds, 0, "a fresh process should reuse the compiled probe");
} else {
  test("reuse the compiled probe until inputs change or runtime assets disappear", async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), "terraria-probe-"));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const dir = project(cwd);
    await cp("tools/api-probe", dir, {
      recursive: true,
      filter: (path) => !["bin", "obj"].includes(basename(path)),
    });
    children.subscribe(track);
    t.after(() => children.unsubscribe(track));
    await Promise.all([search(cwd), search(cwd)]);
    assert.equal(builds, 1);
    await search(cwd);
    assert.equal(builds, 1);
    await promisify(execFile)(process.execPath, [
      import.meta.filename,
      "--reuse",
      cwd,
    ]);

    const output = join(dir, "bin/Release/net8.0");
    const cached = (action) =>
      inspect(
        cwd,
        join(output, "api-probe.dll"),
        "fixture",
        { source: "vanilla", action },
        true,
        undefined,
        join(cwd, "cache"),
      );
    await cached("dump");
    assert.match(await cached("status"), / fresh\n/);
    await appendFile(join(dir, "References.cs"), "\n// fixture change\n");
    assert.match(await cached("status"), / stale\n/);
    await search(cwd);
    assert.equal(builds, 2);
    await search(cwd);
    assert.equal(builds, 2);

    for (const name of [
      "api-probe.runtimeconfig.json",
      "api-probe.deps.json",
      "ICSharpCode.Decompiler.dll",
      "api-probe.dll",
    ]) {
      await rm(join(output, name));
      const before = builds;
      await search(cwd);
      assert.equal(builds, before + 1, name);
    }
  });
}
