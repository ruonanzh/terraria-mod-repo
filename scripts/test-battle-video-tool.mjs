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
import register from "../.pi/extensions/generate-2d-asset.ts";
import { runArtGeneration } from "../.pi/lib/art-generation.ts";
import { useArkImageCredential } from "./fixtures/ark-image.mjs";

test("submit once, resume safely and reselect cached MP4 frames offline", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "terraria-video-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  useArkImageCredential(t, cwd);
  const modDir = "your_mods/animation";
  mkdirSync(join(cwd, modDir), { recursive: true });
  const reference = modDir + "/npc.png";
  writeFileSync(
    join(cwd, reference),
    encodePng({ width: 40, height: 56, rgba: Buffer.alloc(8960, 255) }),
  );
  const ctx = {
    cwd,
    hasUI: true,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: modDir } },
      ],
    },
    ui: { confirm: t.mock.fn(async () => true) },
  };
  const call = (video, extra = {}) =>
    runArtGeneration(
      {
        modDir,
        reference,
        source: reference,
        video,
        type: "town_npc",
        action: video === "submit" ? "generate" : "process",
        prompt: "Walk",
        name: "walk",
        ...extra,
      },
      ctx,
      { getSettings: () => ({}) },
    );
  let url = "http://invalid.example/file";
  const network = t.mock.method(globalThis, "fetch", async (endpoint, init) => {
    if (init.method === "POST") {
      assert.equal(JSON.parse(init.body).content.length, 2);
      return Response.json({ id: "task-1" });
    }
    if (String(endpoint) === url) {
      assert.equal(init.headers, undefined);
      return new Response(
        readFileSync(join(import.meta.dirname, "fixtures/battle-video.mp4")),
      );
    }
    return Response.json({ status: "succeeded", content: { video_url: url } });
  });
  const palette = modDir + "/large.gpl";
  writeFileSync(
    join(cwd, palette),
    "GIMP Palette\n" +
      Array.from({ length: 257 }, (_, i) =>
        [i % 256, i >> 8, 0].join(" "),
      ).join("\n"),
  );
  assert.equal(
    (await call("submit", { prompt: '"'.repeat(32768) })).code,
    "METADATA_TOO_LARGE",
  );
  assert.equal((await call("submit", { palette })).code, "PALETTE_TOO_LARGE");
  assert.equal(ctx.ui.confirm.mock.callCount(), 0);
  assert.equal(network.mock.callCount(), 0);
  const result = await call("submit");
  assert.equal(result.taskId, "task-1", JSON.stringify(result));
  assert.equal((await call("submit")).code, "OUTPUT_EXISTS");
  assert.equal((await call("resume")).code, "BAD_VIDEO_DOWNLOAD");
  url = "https://example.com/raw";
  const resumed = await call("resume");
  assert.equal(resumed.ok, true);
  assert.match(result.next, /video=resume.*same job name.*Do not submit/);
  assert.match(resumed.next, /video=process.*frame indices in frames/);
  assert.equal(
    (await call("process", { frames: [4, 1] })).code,
    "INVALID_FRAMES",
  );
  let tool;
  register({
    registerTool(value) {
      tool = value;
    },
    getSettings() {
      throw Error("offline");
    },
  });
  const { details: selected } = await tool.execute(
    "offset",
    {
      type: "town_npc",
      modDir,
      reference,
      action: "process",
      video: "process",
      name: "walk",
      frames: [1, 6, 9],
    },
    undefined,
    undefined,
    ctx,
  );
  assert.deepEqual(selected.frames, [1, 6, 9], JSON.stringify(selected));
  assert.equal((await call("process", { frames: [6, 9] })).ok, true);
  assert.equal(selected.firstFrame, 0);
  assert.equal(selected.tailFrame, selected.video.frameCount - 1);
  assert.equal(selected.paths.length, 3);
  assert.ok(!selected.paths.includes(selected.tailCheck));
  assert.ok(!selected.paths.includes(selected.firstCheck));
  assert.equal(selected.approvedValidation.baseline, 56);
  for (const name of ["first", "tail"]) {
    const img = decodePng(readFileSync(join(cwd, selected[name + "Check"])));
    assert.equal(img.height, 56);
    assert.ok(selected[name + "Validation"].bounds);
  }
  assert.equal(selected.frameChecks.length, 3);
  assert.deepEqual(
    selected.observations.map((m) => m.sourceFrame),
    [1, 6, 9],
  );
  assert.equal(
    JSON.parse(readFileSync(join(cwd, selected.motionReport))).version,
    2,
  );
  assert.notEqual(selected.motionReport, selected.selection);
  for (const k of [
    "tailVsFirst",
    "tailVsApproved",
    "firstVsApproved",
    "sampledEndVsFirst",
  ])
    assert.ok(Number.isInteger(selected[k]));
  const zero = await call("process", { frames: [0, 1] });
  assert.deepEqual(
    readFileSync(join(cwd, selected.firstCheck)),
    readFileSync(join(cwd, zero.paths[0])),
  );
  const image = decodePng(readFileSync(join(cwd, selected.paths[0])));
  assert.deepEqual([image.width, image.height, image.rgba[3]], [40, 56, 0]);
  assert.deepEqual(selected.crop, [120, 40, 400, 560]);
  const job = join(cwd, result.request, "..");
  assert.equal((await call("process", { frames: selected.frames })).ok, true);
  writeFileSync(join(cwd, selected.selection), "{}");
  assert.equal(
    (await call("process", { frames: selected.frames })).code,
    "OUTPUT_CONFLICT",
  );
  for (const file of [
    "approved.png",
    "source.mp4",
    "reference.png",
    "request.json",
    "task-id.txt",
  ]) {
    const target = join(job, file);
    const original = readFileSync(target);
    writeFileSync(
      target,
      Buffer.concat([
        original,
        Buffer.from(file === "task-id.txt" ? "2" : " "),
      ]),
    );
    assert.equal(
      (await call("process", { frames: [2] })).code,
      "VIDEO_CACHE_MISMATCH",
      file,
    );
    writeFileSync(target, original);
  }
  assert.equal(network.mock.callCount(), 4);
});

test("reject audio before frame processing", async () => {
  const { decodeBattleVideo, findVideoDecoder } =
    await import("../.pi/lib/battle-video-decode.ts");
  await assert.rejects(
    decodeBattleVideo(
      await findVideoDecoder(),
      join(import.meta.dirname, "fixtures/battle-video-audio.mp4"),
    ),
    /VIDEO_SOURCE_HAS_AUDIO/,
  );
});
test("walk review distinguishes RGB noise, silhouette motion and protected violet", async () => {
  const { reviewVideoMotion } = await import("../.pi/lib/battle-video-tool.ts");
  const pose = (x, color) => {
    const rgba = Buffer.alloc(4 * 4 * 4);
    rgba.set([...color, 255], 4 * (4 + x));
    rgba.set([75, 73, 30, 255], 4 * (8 + x));
    return { width: 4, height: 4, rgba };
  };
  const a = pose(1, [50, 40, 30]),
    b = pose(1, [51, 41, 31]),
    c = pose(2, [100, 0, 120]);
  const still = reviewVideoMotion([a, b], a, [], true);
  assert.ok(still.warnings.includes("NO_SILHOUETTE_MOTION"));
  assert.equal(still.motion[1].outlineDelta, 0);
  assert.equal(still.motion[1].rgbDelta, 1);
  assert.deepEqual(reviewVideoMotion([a, b], a, [], false).warnings, []);
  const moving = reviewVideoMotion([a, c], a, [], true);
  assert.deepEqual(moving.warnings, ["CHROMA_FRINGE"]);
  assert.equal(moving.motion[1].outlineDelta, 4);
  assert.equal(moving.motion[1].baseline, 3);
  assert.equal(moving.motion[1].centroid[0] - moving.motion[0].centroid[0], 1);
  assert.equal(moving.motion[1].fringePixels, 1);
  assert.deepEqual(
    [...moving.repairs[1].rgba.subarray(24, 28)],
    [75, 73, 30, 255],
  );
  assert.equal(c.rgba[24], 100);
  for (const safe of [
    reviewVideoMotion([c], c, [], true),
    reviewVideoMotion([c], a, ["#69007d"], true),
  ]) {
    assert.deepEqual(safe.warnings, []);
    assert.equal(safe.repairs[0], undefined);
  }
});
