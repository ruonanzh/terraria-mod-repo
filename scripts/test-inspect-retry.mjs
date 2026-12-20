import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import { copyFile, cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test from "node:test";
import { inspect } from "../.pi/lib/decompile.ts";

test("failed automatic dumps remember errors only for the same cache and inputs", async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), "terraria-retry-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const project = join(cwd, "tools/api-probe");
  await cp("tools/api-probe", project, {
    recursive: true,
    filter: (path) => !["bin", "obj"].includes(basename(path)),
  });
  const file = join(cwd, "Fixture.exe");
  await writeFile(file, "invalid assembly");

  let dumps = 0;
  const children = channel("child_process");
  const track = ({ process: child }) => {
    child.once("spawn", () => {
      const args = child.spawnargs;
      if (
        args.includes("--action") &&
        args[args.indexOf("--action") + 1] === "dump"
      )
        dumps++;
    });
  };
  children.subscribe(track);
  t.after(() => children.unsubscribe(track));

  const run = (action, cache = "first", build = "fixture", signal) =>
    inspect(
      cwd,
      file,
      build,
      { source: "vanilla", action, target: "ApiProbe" },
      true,
      signal,
      join(cwd, cache),
    );

  await assert.rejects(run("search"));
  assert.equal(dumps, 1);
  await run("status");
  assert.equal(dumps, 1);
  await assert.rejects(run("search"));
  const repeated = dumps;
  await assert.rejects(run("search", "second"));
  assert.equal(dumps, repeated + 1);
  await assert.rejects(run("dump"));
  assert.equal(dumps, repeated + 2);

  await assert.rejects(run("search", "first", "new-build"));
  assert.equal(dumps, repeated + 3);

  // The failed probe built the fixture in this test's disposable project.
  await copyFile(join(project, "bin/Release/net8.0/api-probe.dll"), file);
  const repaired = (signal) => run("search", "first", "new-build", signal);
  await assert.rejects(repaired(AbortSignal.abort()));
  const afterCancel = dumps;
  assert.match(await repaired(), /ApiProbe\.cs/);
  assert.equal(dumps, afterCancel + 1);
  await repaired();
  assert.equal(dumps, afterCancel + 1);

  // A stale cache must not satisfy either query after another failed rebuild.
  await writeFile(file, "different invalid assembly");
  let message;
  await assert.rejects(repaired(), (error) => {
    message = error.message;
    return true;
  });
  assert.equal(dumps, afterCancel + 2);
  await assert.rejects(repaired(), { message });
  assert.equal(dumps, afterCancel + 2);
  assert.equal(
    repeated,
    1,
    "a repeated failed lookup must not start another dump",
  );
});
