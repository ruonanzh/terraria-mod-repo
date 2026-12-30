import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { decodePng, encodePng } from "../.pi/lib/art-png.ts";
import { newImage } from "../.pi/lib/static-art.ts";
import { layout } from "../.pi/lib/art-layout.ts";

import { processReplacement, processSheet } from "../.pi/lib/art-processing.ts";

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "replacement-art-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modPath = "your_mods/Example";
  mkdirSync(join(cwd, modPath), { recursive: true });
  const source = modPath + "/source.png";
  const out = modPath + "/result.png";
  const ctx = {
    cwd,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath } },
      ],
    },
  };
  const run = (input, signal) =>
    processReplacement({ source, out, ...input }, ctx, signal);
  const write = (image) => writeFileSync(join(cwd, source), encodePng(image));
  const read = (path) => {
    const { width, height, rgba } = decodePng(readFileSync(join(cwd, path)));
    return { width, height, rgba };
  };
  return { cwd, modPath, source, out, run, write, read };
}

// Same edge colors and dominant-color ties as the tModLoader art tests.
test("offline outline keeps alpha, canvas, source and prior exports", async (t) => {
  const { source, out, run, write, read } = fixture(t);
  const image = newImage(17, 17);
  image.rgba.fill(Buffer.from([200, 100, 50, 180]));
  image.rgba[image.rgba.length - 1] = 0;
  write(image);
  const adaptive = await run({ action: "outline" });
  const uniform = await run({ action: "outline", outline: "uniform" });
  assert.equal(adaptive.path, out);
  assert.notEqual(uniform.path, out);
  assert.deepEqual(read(source), image);
  const result = read(out);
  assert.deepEqual([result.width, result.height], [17, 17]);
  assert.deepEqual([...result.rgba.subarray(0, 4)], [40, 20, 10, 180]);
  assert.deepEqual([...result.rgba.subarray(-4)], [200, 100, 50, 0]);
  assert.deepEqual(
    [...read(uniform.path).rgba.subarray(0, 4)],
    [104, 52, 26, 180],
  );
  await assert.rejects(
    run({ action: "outline", out: "your_mods/Other/file.png" }),
    /INVALID_PATH/,
  );
});

const native =
  process.env.UNFAKE_BIN ||
  (process.platform === "darwin" && process.arch === "arm64") ||
  (process.platform === "win32" && process.arch === "x64");
test(
  "offline pixelate preserves odd dimensions and resolves tied colors consistently",
  { skip: !native },
  async (t) => {
    const { source, run, write, read } = fixture(t);
    const image = newImage(7, 5);
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 6; x++)
        image.rgba.set([20, 60, 100, 255], 4 * (y * 7 + x));
    const expected = Buffer.from(image.rgba);
    image.rgba[0] = 240;
    image.rgba[4 * 3] = image.rgba[4 * 10] = 100;
    write(image);
    const first = await run({ action: "pixelate" });
    const again = await run({ action: "pixelate", source: first.path });
    assert.deepEqual(read(source), image);
    assert.deepEqual(read(first.path), { ...image, rgba: expected });
    assert.deepEqual(read(again.path), read(first.path));
  },
);

function star() {
  const image = newImage(22, 26 * 8);
  image.rgba.fill(Buffer.from([108, 120, 130, 255]));
  for (let frame = 0; frame < 8; frame++) {
    const end = image.width * 4 * (frame + 1) * 26;
    image.rgba.fill(
      Buffer.from([220, 10 + frame, 75, 0]),
      end - 2 * image.width * 4,
      end,
    );
  }
  return {
    image,
    table: {
      ...layout("item_sheet", { template: "star" }, image.width, image.height),
      template: "star",
    },
  };
}

function checkGaps(result, original) {
  assert.deepEqual([result.width, result.height], [22, 208]);
  const row = 22 * 4;
  for (let i = 0; i < 8; i++) {
    const end = (i + 1) * 26 * row;
    assert.deepEqual(
      result.rgba.subarray(end - 2 * row, end),
      original.rgba.subarray(end - 2 * row, end),
    );
  }
}

test("replacement item animations keep the vanilla canvas and per-frame gaps, even when a pulse would expand", async () => {
  const icon = newImage(22, 24);
  icon.rgba.fill(Buffer.from([20, 90, 140, 255]));
  for (const animation of ["pulse", "twinkle", "glow", "shine"]) {
    const target = star();
    const result = await processSheet(
      { action: "animate", key: "Images/Item_75", animation },
      icon,
      target,
    );
    checkGaps(result, star().image);
    const frames = target.table.cells.map(([, y, w, h]) =>
      result.rgba.subarray(y * w * 4, (y + h) * w * 4),
    );
    assert.ok(
      frames.some((f) => !f.equals(frames[0])),
      animation,
    );
    if (animation === "pulse") {
      assert.deepEqual(frames[0], icon.rgba);
      assert.ok(frames[4][3] < 255);
      assert.equal(frames[4][4 * (22 * 12 + 11) + 3], 255);
    }
  }
});

test("replacement animation rejects food states and mismatched input", async () => {
  const command = {
    action: "animate",
    key: "Images/Item_75",
    animation: "glow",
  };
  const icon = newImage(22, 24);
  icon.rgba.fill(200);
  await assert.rejects(
    processSheet(command, star().image, star()),
    /INVALID_ITEM_FRAME/,
  );
  const food = star();
  food.table.template = "food";
  await assert.rejects(
    processSheet(command, icon, food),
    /INVALID_ITEM_ANIMATION/,
  );
});

test("a border cannot sample a neighboring frame and cannot overwrite the gap", async () => {
  const image = newImage(16, 32);
  image.rgba.fill(Buffer.from([200, 100, 50, 255]));
  const table = layout(
    "npc",
    { template: "custom", columns: 1, rows: 2 },
    16,
    32,
  );
  const result = await processSheet(
    { action: "outline", outline: "uniform" },
    image,
    { image, table },
  );
  for (const y of [15, 16]) assert.equal(result.rgba[4 * (16 * y + 8)], 104);
  const sample = star();
  const sheet = await processSheet({ action: "outline" }, sample.image, sample);
  checkGaps(sheet, star().image);
});

test(
  "pixelate preserves gaps and complete frames outside the changed block",
  { skip: !native },
  async () => {
    const sample = star();
    sample.image.rgba[0] = 35;
    const sheet = await processSheet(
      { action: "pixelate" },
      sample.image,
      sample,
    );
    assert.deepEqual(sheet.rgba, star().image.rgba);
  },
);

test("an inward pulse never discards a one-block subject", async () => {
  const image = newImage(2, 8),
    icon = newImage(2, 2);
  icon.rgba.fill(255);
  const table = layout(
    "item_sheet",
    { columns: 1, rows: 2, step: [2, 4], sample: [2, 2] },
    2,
    8,
  );
  const result = await processSheet(
    { action: "animate", key: "Images/Item_1", animation: "pulse" },
    icon,
    { image, table },
  );
  assert.deepEqual(result.rgba.subarray(4 * 2 * 4, 4 * 2 * 6), icon.rgba);
});

test(
  "pixelate retains already uniform alpha and invisible colors outside the repaired block",
  { skip: !native },
  async (t) => {
    const { run, write, read } = fixture(t);
    const image = newImage(6, 2);
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 6; x++)
        image.rgba.set(
          [20, 40, 80, x < 2 ? 255 : x < 4 ? 110 : 0],
          4 * (y * 6 + x),
        );
    const expected = Buffer.from(image.rgba);
    image.rgba[0] = 255;
    write(image);
    const result = await run({ action: "pixelate" });
    assert.deepEqual(read(result.path).rgba, expected);
  },
);

test("vanilla extraction supplies the animation layout and preserves the original", async (t) => {
  const { cwd, modPath, write, read, run } = fixture(t);
  const original = star().image;
  writeFileSync(join(cwd, "original.png"), encodePng(original));
  mkdirSync(join(cwd, "tools"));
  writeFileSync(
    join(cwd, "tools/find-game-asset-worker.ts"),
    `
    import { parentPort,workerData } from "node:worker_threads";
    import {join} from "node:path";
    const {params,cwd}=workerData;
    const item = params.source==="vanilla" && params.key==="Images/Item_75" && params.action==="extract"
      ? {png:join(cwd,"original.png"),layout:{frameCount:8,frameWidth:22,frameHeight:24,strideY:26}}
      : undefined;
    parentPort.postMessage({item});
  `,
  );
  const icon = newImage(22, 24);
  icon.rgba.fill(Buffer.from([120, 125, 130, 255]));
  write(icon);
  const result = await run({
    action: "animate",
    key: "Images/Item_75",
    animation: "pulse",
    frames: 3,
  });
  assert.equal(result.ok, true);
  assert.equal(result.card, undefined);
  const sheet = read(result.path);
  checkGaps(sheet, original);
  assert.deepEqual(read("original.png"), original);
  // A source cell may come directly from an extracted sheet.
  const fromSheet = await run({
    action: "animate",
    key: "Images/Item_75",
    animation: "twinkle",
    crop: [0, 0, 22, 24],
    source: result.path,
    out: modPath + "/from-sheet.png",
  });
  checkGaps(read(fromSheet.path), original);
  const fallback = await run({
    action: "animate",
    key: "Images/Item_99",
    animation: "glow",
    frames: 3,
    out: modPath + "/new.png",
  });
  assert.equal(read(fallback.path).height, 3 * 26);
  await assert.rejects(run({ action: "outline" }, AbortSignal.abort()), {
    name: "AbortError",
  });
});
test("an explicit crop returns only the requested rectangle", async (t) => {
  const { write, read, run } = fixture(t);
  const img = newImage(10, 8);
  img.rgba.fill(Buffer.from([140, 80, 60, 255]));
  write(img);
  for (const action of ["outline", "pixelate"]) {
    const result = read((await run({ action, crop: [2, 2, 6, 4] })).path);
    assert.deepEqual([result.width, result.height], [6, 4]);
    await assert.rejects(run({ action, crop: [4, 4, 8, 6] }), /INVALID_CROP/);
  }
});
