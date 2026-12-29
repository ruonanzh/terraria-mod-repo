// Adapted from tmodloader-mod-repo scripts/test-inspect-cache.mjs.
import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import {
  appendFile,
  copyFile,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import register from "../.pi/extensions/inspect-game-code.ts";

test("registered code queries share partial coverage until forced or stale", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "inspect-cache-"));
  const previous = process.env.DECOMPILED_ROOT;
  process.env.DECOMPILED_ROOT = join(root, "cache");
  t.after(async () => {
    if (previous === undefined) delete process.env.DECOMPILED_ROOT;
    else process.env.DECOMPILED_ROOT = previous;
    await rm(root, { recursive: true, force: true });
  });
  const cwd = join(root, "repo");
  const probeFiles = await readdir("tools/api-probe", {
    withFileTypes: true,
  });
  for (const path of [
    ".pi/lib/decompile.json",
    "vendor/csharp-game-inspector/revision.json",
    ...probeFiles
      .filter((f) => f.isFile())
      .map((f) => "tools/api-probe/" + f.name),
  ])
    await cp(path, join(cwd, path));
  const gameDir = join(root, "game");
  const gameAssembly = join(gameDir, "Terraria.exe");
  await mkdir(gameDir);
  await copyFile("tools/api-probe/api-probe.dll", gameAssembly);
  await writeFile(
    join(cwd, ".gamer-agent.local.json"),
    JSON.stringify({ gameDir, gameAssembly }),
  );

  let tool;
  register({ registerTool: (value) => (tool = value) });
  assert.deepEqual(tool.outputSchema?.required, ["status", "action"]);
  const run = (action, params = {}) =>
    tool.execute("test", { action, ...params }, undefined, undefined, {
      cwd,
    });
  let runs = 0;
  const children = channel("child_process");
  const track = ({ process: child }) =>
    child.once("spawn", () => {
      const args = child.spawnargs;
      if (args[args.indexOf("--action") + 1] === "dump") runs++;
    });
  children.subscribe(track);
  t.after(() => children.unsubscribe(track));

  for (const source of ["vanilla", "tml"]) {
    const old = join(root, "cache", "repo", source);
    await mkdir(old, { recursive: true });
    await writeFile(join(old, "kept.txt"), "previous");
  }
  const manifest = join(root, "cache", "repo-vanilla", "MANIFEST.json");
  const results = await Promise.all([run("dump"), run("dump"), run("dump")]);
  assert.equal(runs, 1);
  assert.equal(
    results.filter((r) =>
      r.content[0].text.startsWith("PASS: The source cache is current."),
    ).length,
    2,
  );

  for (const { content, structuredContent: result } of results) {
    assert.equal(result.action, "dump");
    assert.equal(result.status, "PASS");
    assert.equal(
      result.reused,
      content[0].text.startsWith("PASS: The source cache is current."),
    );
  }

  const first = (await run("type", { target: "ApiProbe", limit: 1 }))
    .structuredContent;
  assert.equal(first.page.next_offset, 1);
  const second = (
    await run("type", {
      target: "ApiProbe",
      limit: 1,
      offset: first.page.next_offset,
    })
  ).structuredContent;
  assert.equal(second.page.offset, 1);
  assert.notEqual(second.text, first.text);

  // A legacy manifest can record failed types without a partial marker.
  const data = JSON.parse(await readFile(manifest, "utf8"));
  data.assemblies[0].failed = 2;
  delete data.partial;
  await writeFile(manifest, JSON.stringify(data));
  const target = "ApiProbe";
  for (const [action, params] of [
    ["status"],
    ["dump"],
    ["search", { target }],
    ["type", { target }],
    ["body", { target, member: "Main" }],
    ["search", { target: "AbsentMarker123" }],
  ]) {
    const {
      content,
      details,
      structuredContent: result,
    } = await run(action, params);
    assert.equal(result.action, action);
    assert.equal(result.status, "PARTIAL");
    assert.equal(result.failedTypes, 2);
    assert.deepEqual(result.failedAssemblies, details.failedAssemblies);
    if (action === "dump") assert.equal(result.reused, true);
    if (params) {
      assert.deepEqual(
        result.page,
        JSON.parse(content[0].text.match(/# Page: (.+)/)[1]),
      );
      if (action === "search") {
        assert.equal(result.rows.length, result.page.returned);
        if (params.target === target) assert.ok(result.rows.length > 0);
        else assert.equal(result.page.next_offset, null);
      } else assert.match(result.text, /Main/);
    }
    assert.match(
      content[0].text,
      /^PARTIAL: Some types could not be decompiled/,
    );
    assert.match(content[0].text, /NEXT: .*force=true/);
    assert.equal(details.ok, false);
    assert.equal(details.failedTypes, 2);
    assert.deepEqual(details.failedAssemblies, [
      { assembly: "Terraria.exe", failed: 2 },
    ]);
    if (params?.target === "AbsentMarker123") {
      assert.match(content[0].text, /Do not conclude/);
      assert.match(content[0].text, /# Page: .*"returned":0/);
    } else if (params) assert.match(content[0].text, /ApiProbe\.cs/);
  }
  assert.equal(runs, 1);
  assert.match((await run("dump", { force: true })).content[0].text, /^PASS:/);
  assert.match(
    (await run("search", { target: "AbsentMarker123" })).content[0].text,
    /^PASS: 0 matches/,
  );
  assert.equal(runs, 2);
  await appendFile(gameAssembly, "fixture revision");
  assert.match((await run("status")).content[0].text, /stale/);
  assert.match(
    (await run("search", { target })).content[0].text,
    /ApiProbe\.cs/,
  );
  assert.equal(runs, 3);
  const current = await run("dump");
  assert.equal(current.content[0].text, "PASS: The source cache is current.");
  assert.equal(current.structuredContent.reused, true);
  assert.equal(runs, 3);
  const previousManifest = await readFile(manifest, "utf8");
  await writeFile(gameAssembly, "bad replacement");
  await assert.rejects(run("search", { target }));
  assert.equal(await readFile(manifest, "utf8"), previousManifest);
  await copyFile("tools/api-probe/api-probe.dll", gameAssembly);
  await assert.rejects(
    tool.execute(
      "test",
      { action: "search", target },
      AbortSignal.abort(),
      undefined,
      { cwd },
    ),
    { name: "AbortError" },
  );
  assert.equal(
    (await run("search", { target })).structuredContent.status,
    "PASS",
  );
  for (const source of ["vanilla", "tml"]) {
    assert.equal(
      await readFile(join(root, "cache", "repo", source, "kept.txt"), "utf8"),
      "previous",
    );
  }
});
