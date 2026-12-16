import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  readFileSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encodePng, decodePng } from "../.pi/lib/art-png.ts";
import { runStaticArtTool } from "../.pi/lib/static-art-tool.ts";
test("bound references, offline retry, conflicts, traversal, links and read-only sessions", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "terraria-art-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/A";
  const root = join(cwd, modDir);
  mkdirSync(root, { recursive: true });
  mkdirSync(join(cwd, "your_mods/B"));
  const reference = modDir + "/ref.png";
  const original = encodePng({
    width: 4,
    height: 4,
    rgba: Buffer.alloc(64, 255),
  });
  writeFileSync(join(cwd, reference), original);
  const entries = [
    { type: "custom", customType: "mod", data: { modPath: root } },
  ];
  const run = (p) =>
    runStaticArtTool(
      {
        action: "process",
        type: "static",
        modDir,
        reference,
        name: "first",
        ...p,
      },
      { cwd, sessionManager: { getEntries: () => entries } },
    );
  assert.equal((await run({ action: "refs" })).grid.block, 2);
  const mask = modDir + "/mask.png";
  const rgba = Buffer.alloc(64);
  rgba[3] = 1;
  writeFileSync(join(cwd, mask), encodePng({ width: 4, height: 4, rgba }));
  const request = {
    action: "recolor",
    mode: "map",
    map: { "#ffffff": "#112233" },
    name: "masked",
    mask,
  };
  const painted = await run(request);
  const expected = Buffer.alloc(64, 255);
  expected.write("112233", "hex");
  assert.deepEqual(
    decodePng(readFileSync(join(cwd, painted.path))).rgba,
    expected,
  );
  assert.equal(painted.check.dimensions, true);
  assert.equal(painted.source, reference);
  assert.equal(painted.palettePath, undefined);
  await assert.rejects(run(request), /OUTPUT_CONFLICT/);
  const out = modDir + "/.preview/\u9009\u9879 A/slot_v1.png";
  const version = { ...request, name: undefined, out };
  const v1 = await run(version);
  assert.equal(v1.path, out);
  const bytes = readFileSync(join(cwd, out));
  assert.deepEqual(decodePng(bytes).rgba, expected);
  const retry = await run({ ...version, map: { "#ffffff": "#99aabb" } });
  assert.equal(retry.ok, true);
  assert.equal(retry.path.replace(/_[0-9a-f-]{36}\.png$/, ".png"), out);
  assert.notDeepEqual(readFileSync(join(cwd, retry.path)), bytes);
  const concurrent = { ...version, out: modDir + "/.preview/shared.png" };
  const attempts = await Promise.all([run(concurrent), run(concurrent)]);
  assert.equal(new Set(attempts.map((a) => a.path)).size, 2);
  assert.ok(attempts.some((a) => a.path === concurrent.out));
  for (const a of attempts) assert.deepEqual(readFileSync(join(cwd, a.path)), bytes);
  const v2 = await run({
    ...version,
    out: out.replace("v1", "v2"),
    map: { "#ffffff": "#99aabb" },
  });
  assert.notDeepEqual(readFileSync(join(cwd, v2.path)), bytes);
  assert.deepEqual(readFileSync(join(cwd, out)), bytes);
  for (const bad of ["your_mods/B/x.png", modDir + "/../B/x.png", modDir + "/x.jpg", ""])
    await assert.rejects(run({ ...version, out: bad }), /INVALID_PATH/);
  await assert.rejects(run({ action: "refs", out }), /INVALID_ACTION/);
  await assert.rejects(
    run({ ...request, mask: "your_mods/B/m.png" }),
    /INVALID_PATH/,
  );
  await assert.rejects(run({ ...request, mask: "" }), /INVALID_/);
  const first = await run({ recolor: { "#ffffff": "#000000" } });
  assert.equal(decodePng(readFileSync(join(cwd, first.path))).rgba[0], 0);
  assert.deepEqual(readFileSync(join(cwd, reference)), original);
  assert.match(first.preview, /^your_mods\//);
  assert.equal(
    (await run({ action: "check", source: first.path, name: "second" })).ok,
    true,
  );
  await assert.rejects(run({}), /CONFLICT/);
  await assert.rejects(run({ modDir: "your_mods/B" }), /WRONG_MOD/);
  await assert.rejects(
    run({ reference: modDir + "/../B/ref.png" }),
    /INVALID_PATH/,
  );
  symlinkSync(join(cwd, "your_mods/B"), join(root, "link"), "junction");
  await assert.rejects(run({ ...version, out: modDir + "/link/x.png" }), /LINK/);
  await assert.rejects(run({ reference: modDir + "/link/file.png" }), /LINK/);
  entries.push({ type: "custom", customType: "game-helper" });
  await assert.rejects(run(request), /HELPER_READ_ONLY/);
  await assert.rejects(run({}), /HELPER_READ_ONLY/);
});
