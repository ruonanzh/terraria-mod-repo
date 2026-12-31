import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  existsSync,
} from "node:fs";

import test from "node:test";
import assert from "node:assert/strict";
import { decodePng, encodePng } from "../.pi/lib/art-png.ts";
import { composeItemScenes } from "../.pi/lib/item-scenes.ts";
import { layout } from "../.pi/lib/art-layout.ts";
import { newImage } from "../.pi/lib/static-art.ts";

const stage = {
  slot: newImage(52, 52),
  world: newImage(112, 80),
  player: newImage(112, 80),
  platter: newImage(112, 80),
  guide: newImage(24, 48),
  groundY: 63,
  hand: [55, 43],
};
const red = 0xe02310ff,
  blue = 0x1122eeff,
  green = 0x11ee22ff;

function pixel(image, x, y) {
  return image.rgba.readUInt32BE((y * image.width + x) * 4);
}

test("food shows separate inventory, hand and platter frames without trimming the inventory twice", () => {
  const food = newImage(4, 18);
  for (const [row, color] of [
    [3, red],
    [11, blue],
    [17, green],
  ])
    food.rgba.writeUInt32BE(color, row * 4 * 4);
  const table = {
    ...layout("item_sheet", { template: "food" }, 4, 18),
    template: "food",
  };
  for (const topHeight of [6, 4]) {
    table.cells[0][3] = topHeight;
    const scenes = composeItemScenes(
      stage,
      food,
      food,
      { held: true, grip: [0, 0] },
      table,
    );
    assert.equal(
      pixel(decodePng(scenes.world.finished), 54, stage.groundY - 1),
      red,
    );
    assert.equal(pixel(decodePng(scenes.right.finished), 55, 48), blue);
    assert.equal(
      pixel(decodePng(scenes.plate.finished), 54, stage.groundY + 1),
      green,
    );
  }
});

test("animated item scenes keep each physical cell once for synchronized playback", () => {
  const star = newImage(22, 208),
    replacement = newImage(22, 208);
  for (let i = 0; i < 8; i++) {
    const row = i * 26 + 23;
    star.rgba.writeUInt32BE(red + i * 256, row * 22 * 4);
    replacement.rgba.writeUInt32BE(blue + i * 256, row * 22 * 4);
  }
  const table = {
    ...layout("item_sheet", { template: "star" }, 22, 208),
    sceneStrip: true,
  };
  const pair = composeItemScenes(stage, star, replacement, {}, table).world;
  for (const [side, color] of [
    ["original", red],
    ["finished", blue],
  ]) {
    const frames = decodePng(pair.strip[side]);
    assert.equal(frames.height, stage.world.height * 8);
    for (let i = 0; i < 8; i++)
      assert.equal(
        pixel(frames, 45, stage.world.height * i + stage.groundY - 1),
        color + i * 256,
      );
  }
});

test("the Guide and a large character stand on the same ground without rescaling", async () => {
  const { guideScene } = await import("../.pi/lib/item-stage.ts");
  const character = newImage(200, 158);
  character.rgba.fill(Buffer.from([224, 35, 16, 255]));
  const guide = newImage(24, 48);
  guide.rgba.fill(Buffer.from([17, 34, 238, 255]));
  const world = newImage(112, 80);
  world.rgba.fill(Buffer.from([0, 0, 0, 255]));
  const scene = guideScene({ ...stage, world, guide }, character);
  const last = scene.height - stage.world.height + stage.groundY - 1;
  assert.equal(pixel(scene, 10, last), blue);
  assert.equal(pixel(scene, scene.width - 12, last), red);
  assert.equal(pixel(scene, scene.width - 12, last - 157), red);
  assert.equal(pixel(scene, scene.width - 12, last + 1), 0x000000ff);
});

function workspace(t) {
  const cwd = mkdtempSync(join(tmpdir(), "art-comparison-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const mod = "your_mods/Star";
  function save(path, bytes) {
    const file = join(cwd, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
    return path;
  }
  save(
    "tools/find-game-asset-worker.ts",
    `
    import { parentPort, workerData } from "node:worker_threads";
    import { join } from "node:path";
    import { existsSync } from "node:fs";
    const { params, cwd } = workerData;
    const png = join(cwd,"original.png");
    const layout = params.key === "Images/Item_75" ? { frameCount: 8, frameWidth:22, frameHeight:24, strideY:26 } : undefined;
    parentPort.postMessage(params.action === "extract" && existsSync(png) ? { item: { png, layout } } : {});
  `,
  );
  const ctx = {
    cwd,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: mod } },
      ],
    },
  };
  return { cwd, mod, save, ctx };
}

test("the Agent compares the original above the replacement at the same zoom", async () => {
  const { comparisonImage } = await import("../.pi/lib/art-context.ts");
  const frame = (color) => {
    const image = newImage(40, 56);
    image.rgba.fill(Buffer.from(color));
    return image;
  };
  const before = Array(6).fill(frame([224, 35, 16, 255]));
  const after = Array(6).fill(frame([17, 34, 238, 255]));
  const result = comparisonImage([before, after]);
  const view = decodePng(result.image);
  assert.equal(result.zoom, "3×");
  assert.equal(result.wrapped, false);
  assert.equal(pixel(view, 0, 0), red);
  assert.equal(pixel(view, 0, view.height - 1), blue);
  const wide = Array(16).fill(newImage(300, 100));
  const wrapped = comparisonImage([wide, wide]);
  assert.equal(wrapped.wrapped, true);
  assert.equal(wrapped.zoom, "1×");
  const sample = decodePng(wrapped.image);
  assert.ok(Math.max(sample.width, sample.height) <= 1600);
  const huge = comparisonImage([[newImage(2001, 180)]]);
  assert.equal(huge.zoom, "80%");
  assert.ok(decodePng(huge.image).width <= 1600);
});

test("animation pairs every row with its replacement and keeps all 26 frames in sheet order", async (t) => {
  const { previewComparison } = await import("../.pi/lib/art-comparison.ts");
  const { ctx, mod, save } = workspace(t);
  const sheet = (channel) => {
    const im = newImage(40, 1456);
    for (let i = 0; i < 26; i++) {
      im.rgba.fill(Buffer.from([channel, i, 0, 255]), i * 56 * 160, (i * 56 + 54) * 160);
    }
    return encodePng(im);
  };
  save("original.png", sheet(1));
  const source = save(mod + "/pack/Content/Images/NPC_404.png", sheet(2));
  const result = await previewComparison({
    type: "animation", source, frames: 26, actions: { Walk: [2, 3, 4] },
  }, ctx);
  const [{ image, caption }] = result.artPreview;
  const view = decodePng(image);
  assert.deepEqual([view.width, view.height], [960, 708]);
  assert.match(caption, /margin: 2 px.*Walk \[2, 3, 4\].*original above the replacement.*12 frames per row.*2×.*960 × 708.*original PNG/s);
  for (let i = 0; i < 26; i++) {
    const x = (i % 12) * 80, y = Math.floor(i / 12) * 240;
    for (const side of [0, 1]) {
      const top = y + side * 116;
      const color = ((side + 1) << 24) + (i << 16) + 255;
      assert.equal(pixel(view, x, top), color);
      assert.equal(pixel(view, x + 79, top + 107), color);
      assert.equal(pixel(view, x + 79, top + 111), 0);
    }
  }
});

test("animation without an original keeps its own frame order and short clips need no wrap", async (t) => {
  const { previewComparison } = await import("../.pi/lib/art-comparison.ts");
  const { ctx, mod, save } = workspace(t);
  for (const frames of [3, 26]) {
    const source = save(mod + "/.preview/clip.png", encodePng(newImage(40, 56 * frames)));
    const result = await previewComparison({ type: "animation", source, frames }, ctx);
    const [{ caption, image }] = result.artPreview;
    assert.doesNotMatch(caption, /Each pair|Top row: original/);
    if (frames === 3) assert.doesNotMatch(caption, /rearranged/);
    else {
      assert.match(caption, /12 frames per row/);
      assert.equal(decodePng(image).height, 360);
    }
  }
});

test("animation prefers integer zoom but fits large frames within 2000 px", async () => {
  const { animationGrid } = await import("../.pi/lib/art-wrap.ts");
  for (const [count, w, h, zoom] of [[4, 200, 160, "2×"], [2, 700, 470, "1×"], [1, 2500, 50, "80%"]]) {
    const frames = Array(count).fill(newImage(w, h));
    const grid = animationGrid([frames, frames]);
    assert.equal(grid.zoom, zoom);
    assert.ok(grid.width <= 2000 && grid.height <= 2000);
  }
});

test("a star comparison uses the original samples, ignores gap pixels and leaves both PNGs intact", async (t) => {
  const { previewComparison } = await import("../.pi/lib/art-comparison.ts");
  const { cwd, mod, ctx, save } = workspace(t);
  const star = newImage(22, 208);
  for (let i = 0; i < 8; i++) {
    star.rgba.writeUInt32BE(red, 4 * 22 * (i * 26 + 20));
    star.rgba.writeUInt32BE(green, 4 * 22 * (i * 26 + 25));
  }
  const orig = encodePng(star);
  save("original.png", orig);
  for (let i = 0; i < 8; i++)
    star.rgba.writeUInt32BE(blue, 4 * 22 * (i * 26 + 20));
  const finished = encodePng(star);
  const source = save(mod + "/pack/Content/Images/Item_75.png", finished);
  const result = await previewComparison(
    { type: "animated_item", source },
    ctx,
  );
  assert.equal(result.path, source);
  assert.ok(result.card.startsWith(mod + "/.preview/"));
  assert.ok(existsSync(join(cwd, result.card)));
  assert.equal(result.artPreview.length, 1);
  assert.match(result.artPreview[0].caption, /Images\/Item_75/);
  const preview = decodePng(result.artPreview[0].image);
  const colors = new Set();
  for (let i = 0; i < preview.rgba.length; i += 4)
    colors.add(preview.rgba.readUInt32BE(i));
  assert.ok(colors.has(red) && colors.has(blue) && !colors.has(green));
  const pose = await previewComparison(
    { type: "on_ground", source, frame: 3 },
    ctx,
  );
  assert.equal(pose.bottomMargin, 3);
  assert.equal(pose.card, undefined);
  assert.match(pose.groundInfo.join("\n"), /Frame index: 3/);
  assert.deepEqual(readFileSync(join(cwd, source)), finished);
  assert.deepEqual(readFileSync(join(cwd, "original.png")), orig);
});

test("custom art needs no vanilla source, and a ground check can read an unbound attachment", async (t) => {
  const { previewComparison } = await import("../.pi/lib/art-comparison.ts");
  const { cwd, mod, ctx, save } = workspace(t);
  const image = newImage(12, 48);
  image.rgba.writeUInt32BE(0x0088ff01, (12 * 11 + 2) * 4);
  const source = save(mod + "/.preview/custom.png", encodePng(image));
  const windowsPath = source.replaceAll("/", "\\");
  const windows = await previewComparison(
    { type: "item", source: windowsPath },
    ctx,
  );
  assert.equal(windows.path, source);
  assert.ok(windows.card.endsWith("/.preview/custom.modpage.html"));
  for (const params of [
    { type: "item" },
    { type: "food" },
    { type: "animated_item", frames: 3 },
    { type: "animation", frames: 3, actions: { Run: [1, 0, 1] } },
  ]) {
    const result = await previewComparison({ ...params, source }, ctx);
    assert.equal(result.path, source);
    assert.equal(result.artPreview.length, 1);
    assert.ok(result.card.endsWith(".modpage.html"));
    assert.ok(!result.artPreview[0].caption.includes("Top row: original"));
  }
  const unbound = { cwd, sessionManager: { getEntries: () => [] } };
  const ground = await previewComparison(
    { type: "on_ground", source: join(cwd, source), frames: 3 },
    unbound,
  );
  assert.equal(ground.bottomMargin, 4);
  assert.ok(ground.imagePreview);
  const empty = await previewComparison(
    { type: "on_ground", source, frames: 3, frame: 1 },
    ctx,
  );
  assert.equal(empty.bottomMargin, undefined);
  assert.equal(empty.card, undefined);
  await assert.rejects(
    previewComparison({ type: "animation", source }, ctx),
    /INVALID_PREVIEW/,
  );
  await assert.rejects(
    previewComparison({ type: "on_ground", source, frame: 3, frames: 3 }, ctx),
    /INVALID_PREVIEW/,
  );
  await assert.rejects(
    previewComparison({ type: "item", source, key: "Images/Missing" }, ctx),
    /INPUT_NOT_FOUND/,
  );
  await assert.rejects(
    previewComparison(
      { type: "animation", source, frames: 3, actions: { Run: [0, 3] } },
      ctx,
    ),
    /INVALID_PREVIEW/,
  );
  const inferred = save(
    mod + "/pack/Content/Images/Item_404.png",
    encodePng(image),
  );
  const withoutOriginal = await previewComparison(
    { type: "item", source: inferred },
    ctx,
  );
  assert.doesNotMatch(withoutOriginal.artPreview[0].caption, /Original:/);
  save("original.png", encodePng(newImage(22, 208)));
  await assert.rejects(
    previewComparison({ type: "item", source, key: "Images/Item_75" }, ctx),
    /SHEET_SIZE_MISMATCH/,
  );
});

test("preview_2d_asset distinguishes unavailable textures, unknown layouts and explicit keys", async (t) => {
  const { default: register } =
    await import("../.pi/extensions/preview-2d-asset.ts");
  const { ctx, save, mod } = workspace(t);
  let tool;
  register({
    registerTool(t) {
      tool = t;
    },
  });
  const original = encodePng(newImage(12, 48));
  const source = save(mod + "/pack/Content/Images/NPC_404.png", original);
  const preview = (params) =>
    tool.execute(
      "test",
      { type: "animation", source, frames: 3, ...params },
      undefined,
      undefined,
      ctx,
    );
  const missing = await preview({ key: "Images/NPC_404" });
  assert.equal(missing.details.code, "INPUT_NOT_FOUND");
  assert.match(missing.content[0].text, /^FAIL.*NEXT:/s);
  const onlyFinished = await preview({});
  assert.doesNotMatch(onlyFinished.content[0].text, /Original:/);
  save("original.png", original);
  const manual = await preview({ actions: { Walk: [0, 2] } });
  assert.deepEqual(
    manual.content.map((block) => block.type),
    ["text", "image", "text"],
  );
  assert.match(manual.content[0].text, /Images\/NPC_404/);
  assert.match(manual.content[2].text, /\[Art Card\].*\[Finished PNG\]/s);
  assert.equal(manual.details.frameHeight, 16);
  assert.equal(manual.details.frameCount, 3);
  assert.equal(manual.details.artPreview, undefined);
  const ground = await preview({ type: "on_ground", frame: 1 });
  assert.equal(ground.details.card, undefined);
  assert.equal(ground.details.height, 16);
  assert.match(ground.content[0].text, /no visible pixels/);
});
