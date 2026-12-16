import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runArtSheet } from "../.pi/lib/art-sheet.ts";
import { encodePng, decodePng } from "../.pi/lib/art-png.ts";
import { composeItemScenes } from "../.pi/lib/item-scenes.ts";

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "item-loop-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/Demo";
  mkdirSync(join(cwd, modDir), { recursive: true });
  const ctx = {
    cwd,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: modDir } },
      ],
    },
  };
  const read = (path) => readFileSync(join(cwd, path));
  function write(name, image) {
    const path = modDir + "/" + name + ".png";
    writeFileSync(join(cwd, path), encodePng(image));
    return path;
  }
  const base = { width: 8, height: 6, rgba: Buffer.alloc(192, 255) };
  const reference = write("original", base);
  const second = write("second", { ...base, rgba: Buffer.alloc(192, 128) });
  const run = (params) =>
    runArtSheet({ modDir, reference, type: "item_sheet", ...params }, ctx);
  return { read, write, run, base, sources: [reference, second] };
}

test("animate and assemble publish versioned PNGs without replacing a sheet", async (t) => {
  const { run, read, sources } = fixture(t);
  for (const params of [{ action: "animate", animation: "glow" }, { action: "assemble", sources }]) {
    const out = "your_mods/Demo/.preview/" + params.action + "_v1.png";
    const result = await run({ ...params, out });
    assert.equal(result.output, out);
    assert.ok(decodePng(read(out)).height > 6);
    const retry = await run({ ...params, out });
    assert.notEqual(retry.output, out);
    assert.equal(retry.output.replace(/_[0-9a-f-]{36}\.png$/, ".png"), out);
    assert.deepEqual(read(retry.output), read(out));
  }
});

test("ordered frames, transparent final gap, tick rounding and copied PNG", async (t) => {
  const { run, read, write, sources, base } = fixture(t);
  const result = await run({
    action: "assemble",
    sources,
    duration: 0.51,
    world: false,
  });
  assert.equal(result.ok, true);
  const sheet = decodePng(read(result.output));
  assert.equal(sheet.height, 16);
  assert.equal(sheet.rgba[8 * 8 * 4], 128);
  for (const y of [6, 14])
    assert.ok(sheet.rgba.subarray(y * 32, (y + 2) * 32).every((v) => !v));
  assert.equal(result.animation.ticksPerFrame, 15);
  assert.equal(result.animation.duration, 0.5);
  const loop = read(result.preview);
  const i = loop.indexOf("fcTL");
  assert.ok(i > 0);
  assert.equal(loop.readUInt16BE(i + 24), 15);
  assert.equal(loop.readUInt16BE(i + 26), 60);
  const source = write("copy", sheet);
  const check = await run({ action: "check", source });
  assert.deepEqual(check.animation, result.animation);
  const { table } = JSON.parse(read(check.report));
  const scenes = composeItemScenes(
    { slot: base, world: base, groundY: 6 },
    base,
    sheet,
    {},
    table,
  );
  assert.ok(!scenes.slot.original.includes("acTL"));
  assert.ok(scenes.slot.finished.includes("acTL"));
  assert.ok(!scenes.world.finished.includes("acTL"));
  sheet.rgba[sheet.rgba.length - 1] = 255;
  const bad = write("bad", sheet);
  await assert.rejects(run({ action: "check", source: bad }), /TIMING/);
  const fail = await run({
    action: "check",
    source: bad,
    frames: 2,
    duration: 1,
    reference: bad,
  });
  assert.equal(fail.ok, false);
  assert.match(fail.issues.join(" "), /gap/i);
});

test("defaults and limits", async (t) => {
  const { run, read, sources } = fixture(t);
  for (const [animation, frames, duration] of [
    ["glow", 8, 2],
    ["pulse", 6, 0.6],
    ["shine", 8, 2],
    ["twinkle", 6, 1.5],
  ]) {
    const result = await run({ action: "animate", animation });
    if (animation === "pulse") {
      const { table } = JSON.parse(read(result.report));
      const original = decodePng(read(sources[0]));
      const comparison = composeItemScenes(
        { slot: original, world: original, groundY: 6 },
        original,
        decodePng(read(result.output)),
        {},
        table,
      );
      assert.deepEqual(decodePng(comparison.slot.original), original);
      const checked = await run({ action: "check", source: result.output });
      assert.deepEqual(checked.animation, result.animation);
    }
    assert.equal(result.animation.frames, frames);
    assert.equal(result.animation.duration, duration);
    assert.equal(result.animation.world, true);
    assert.match(read(result.card).toString(), /ticks per frame/);
  }
  for (const frames of [1, 65, 2.5])
    await assert.rejects(
      run({ action: "animate", animation: "glow", frames }),
      /INVALID/,
    );
  await assert.rejects(
    run({ action: "assemble", sources: [sources[0]] }),
    /INVALID/,
  );
});

test("no visible motion warns on generation, recheck and ordered assembly", async (t) => {
  const { run, write, base, sources } = fixture(t);
  const generated = await run({ action: "animate", animation: "glow" });
  const a = Buffer.from(base.rgba);
  a.fill(0, 0, 8);
  const first = write("first", { ...base, rgba: a });
  a[0] = 234;
  const second = write("last", { ...base, rgba: a });
  for (const result of [
    generated,
    await run({ action: "check", source: generated.output }),
    await run({ action: "assemble", sources: [sources[0], sources[0]] }),
    await run({ action: "assemble", sources: [first, second] }),
  ]) {
    assert.equal(result.review, true);
    assert.equal(
      result.issues.filter((s) => s.includes("All frames match")).length,
      1,
    );
  }
});
test("external padded sheet accepts a centered reference only", async (t) => {
  const { run, write } = fixture(t);
  const rgba = Buffer.alloc(12 * 24 * 4);
  for (const start of [0, 12])
    for (let y = start + 2; y < start + 8; y++)
      rgba.fill(start ? 128 : 255, 4 * (y * 12 + 2), 4 * (y * 12 + 10));
  const source = write("external", { width: 12, height: 24, rgba });
  const params = { action: "check", source, frames: 2, duration: 1 };
  const result = await run(params);
  assert.equal(result.ok, true);
  assert.equal(result.review, false);
  for (const width of [9, 14])
    await assert.rejects(
      run({
        ...params,
        reference: write("bad" + width, {
          width,
          height: 6,
          rgba: Buffer.alloc(width * 24, 255),
        }),
      }),
      /INVALID_ITEM_REFERENCE/,
    );
});
