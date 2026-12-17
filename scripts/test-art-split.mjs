import assert from "node:assert/strict";
import test from "node:test";
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encodePng, decodePng } from "../.pi/lib/art-png.ts";
import {
  arkPngResponse,
  useArkImageCredential,
} from "./fixtures/ark-image.mjs";

async function fixture(t, toolName) {
  const cwd = mkdtempSync(join(tmpdir(), "split-art-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const mod = "your_mods/Star";
  const file = (name) => mod + "/.preview/" + name;
  mkdirSync(join(cwd, mod, ".preview"), { recursive: true });
  const reference = file("ref.png");
  const png = (width, height) =>
    encodePng({
      width,
      height,
      rgba: Buffer.alloc(width * height * 4, Buffer.from([32, 64, 128, 255])),
    });
  writeFileSync(join(cwd, reference), png(16, 16));
  const ctx = {
    cwd,
    hasUI: true,
    ui: { confirm: t.mock.fn(async () => true) },
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: mod } },
      ],
    },
  };
  const { default: register } = await import(
    "../.pi/extensions/" + toolName + "-2d-asset.ts"
  );
  let tool;
  register({
    registerTool(t) {
      tool = t;
    },
    getSettings: () => ({}),
  });
  const call = async (params) =>
    (await tool.execute("split", params, undefined, undefined, ctx)).details;
  const bytes = (path) => readFileSync(join(cwd, path));
  return { cwd, ctx, file, reference, call, png, bytes };
}

test("offline edits chain by output path in the bound project", async (t) => {
  const { ctx, file, reference, call, bytes } = await fixture(t, "process");
  t.mock.method(globalThis, "fetch", () => assert.fail("network"));
  const change = {
    action: "recolor",
    source: reference,
    out: file("v1.png"),
    mode: "map",
    map: { "#204080": "#447766" },
  };
  const first = await call(change);
  assert.equal(first.path, change.out);
  assert.equal(decodePng(bytes(first.path)).rgba[0], 68);
  const second = await call(change);
  assert.notEqual(second.path, first.path);
  const loop = await call({
    action: "animate",
    source: first.path,
    out: file("v2.png"),
    animation: "twinkle",
    frames: 6,
    duration: 1,
    crop: [0, 0, 12, 12],
  });
  assert.equal(loop.animation.ticksPerFrame, 10);
  assert.equal(decodePng(bytes(loop.output)).height, 84);
  assert.ok(bytes(loop.preview).length);
  assert.equal(ctx.ui.confirm.mock.callCount(), 0);
  await assert.rejects(
    call({ ...change, out: "your_mods/Other/x.png" }),
    /INVALID_PATH/,
  );
});

test("image generation derives size and palette, then finishes the cached raw offline", async (t) => {
  const { ctx, cwd, reference, call, file, png, bytes } = await fixture(
    t,
    "generate",
  );
  useArkImageCredential(t, cwd);
  const network = t.mock.method(globalThis, "fetch", async (_, init) => {
    const [w, h] = JSON.parse(init.body).size.split("x").map(Number);
    return arkPngResponse(png(w, h));
  });
  const args = {
    action: "generate",
    type: "image",
    reference,
    prompt: "Purple star",
    out: file("star.png"),
    size: [32, 32],
    block: 2,
  };
  const first = await call(args);
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(decodePng(bytes(first.path)).width, 32);
  const again = await call({
    action: "finish",
    type: "image",
    reference,
    source: first.raw,
    out: file("next.png"),
  });
  assert.deepEqual(bytes(again.path), bytes(first.path));
  assert.equal((await call(args)).code, "OUTPUT_EXISTS");
  assert.equal(ctx.ui.confirm.mock.callCount(), 1);
  assert.equal(network.mock.callCount(), 1);
});

test("a video resumes by task ID and reuses its downloaded MP4", async (t) => {
  const { ctx, cwd, reference, call, file, bytes } = await fixture(
    t,
    "generate",
  );
  useArkImageCredential(t, cwd);
  const mp4 = readFileSync(
    join(import.meta.dirname, "fixtures/battle-video.mp4"),
  );
  const network = t.mock.method(globalThis, "fetch", async (url, init) => {
    if (init.method === "POST") return Response.json({ id: "clip-id" });
    if (String(url) === "https://example.com/clip") return new Response(mp4);
    return Response.json({
      status: "succeeded",
      content: { video_url: "https://example.com/clip" },
    });
  });
  const args = {
    action: "generate",
    type: "video",
    reference,
    prompt: "Walk",
    out: file("walk.mp4"),
  };
  const first = await call(args);
  assert.equal(first.taskId, "clip-id", JSON.stringify(first));
  assert.equal((await call(args)).code, "OUTPUT_EXISTS");
  const resume = {
    action: "resume",
    type: "video",
    taskId: first.taskId,
    out: args.out,
  };
  const result = await call(resume);
  assert.equal(result.path, args.out, JSON.stringify(result));
  assert.deepEqual(bytes(result.path), mp4);
  assert.equal(
    (await call({ action: "resume", type: "video", taskId: first.taskId }))
      .path,
    args.out,
  );
  await assert.rejects(call({ ...resume, taskId: "wrong" }), /INVALID_TASK/);
  const selected = await call({
    action: "finish",
    type: "video",
    taskId: first.taskId,
    frames: [1, 6, 9],
  });
  assert.deepEqual(selected.frames, [1, 6, 9], JSON.stringify(selected));
  assert.equal(network.mock.callCount(), 3);
  assert.equal(ctx.ui.confirm.mock.callCount(), 1);
});
