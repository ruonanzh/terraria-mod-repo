import test from "node:test";
import assert from "node:assert/strict";
import { freshness, extractMethod } from "../.pi/lib/decompile.ts";
test("source, build, coverage and binary must match", () => {
  const key = {
    source: "vanilla",
    build: "1",
    sha256: "a",
    coverage: ["Terraria.exe"],
    probe: "v1",
  };
  assert.equal(freshness(key, null), "missing");
  assert.equal(freshness(key, { key }), "fresh");
  for (const field of Object.keys(key))
    assert.equal(
      freshness(key, { key: { ...key, [field]: "changed" } }),
      "stale",
    );
});
test("extract method", () =>
  assert.equal(extractMethod("public void Load()\n{\n}\n", "Load").length, 1));
import { tmpdir } from "node:os";
import { inspect, truncate } from "../.pi/lib/decompile.ts";
import {
  mkdir,
  mkdtemp,
  copyFile,
  writeFile,
  readFile,
  rm,
} from "node:fs/promises";
import { join } from "node:path";
test("UTF-8 truncation", () =>
  assert.ok(Buffer.byteLength(truncate("测".repeat(50000))) < 50000));
test("upgrades and invalid assemblies preserve the other source", async (t) => {
  const sandbox = await mkdtemp(join(tmpdir(), "terra-code-"));
  t.after(() => rm(sandbox, { recursive: true, force: true }));
  const cacheRoot = join(
    sandbox,
    ".gamer-agent-pi/decompiled/terraria-mod-repo",
  );
  await mkdir(cacheRoot, { recursive: true });
  const root = await mkdtemp(join(cacheRoot, "fixture-"));
  // Only the self-built test assembly is inspected in this disposable home.
  const file = join(root, "Fixture.exe");
  const cwd = process.cwd();
  const run = (source, action, build = "1") =>
    inspect(
      cwd,
      file,
      build,
      { source, action, target: "Program" },
      true,
      undefined,
      root,
    );
  const manifest = (source) =>
    readFile(join(root, source, "MANIFEST.json"), "utf8");

  // Build the bundled probe by inspecting metadata, then use that small assembly as a fixture.
  await inspect(
    cwd,
    join(cwd, "tools/api-probe/lib/System.Collections.Immutable.dll"),
    "1",
    { source: "tml", action: "search", target: "ImmutableArray" },
    false,
  );
  await copyFile(
    join(cwd, "tools/api-probe/bin/Release/net8.0/api-probe.dll"),
    file,
  );
  for (const s of ["tml", "vanilla"]) await run(s, "search");
  const other = await manifest("tml");
  const before = await manifest("vanilla");
  await run("vanilla", "search");
  assert.equal(await manifest("vanilla"), before);
  await run("vanilla", "search", "2");
  const after = await manifest("vanilla");
  assert.notEqual(after, before);
  await writeFile(file, "invalid");
  assert.match(await run("vanilla", "status", "2"), / stale/);
  await assert.rejects(run("vanilla", "search", "2"), /Rebuild failed.*stale/);
  assert.equal(await manifest("vanilla"), after);
  assert.equal(await manifest("tml"), other);
});
