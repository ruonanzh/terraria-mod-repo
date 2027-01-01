import assert from "node:assert/strict";
import test from "node:test";
import {
  mkdtempSync,
  mkdirSync,
  readdirSync,
  rmSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encodePng, decodePng } from "../.pi/lib/art-png.ts";

async function previewTool(ctx) {
  const { default: register } =
    await import("../.pi/extensions/preview-2d-asset.ts");
  let api;
  register({
    registerTool(tool) {
      api = tool;
    },
  });
  return (input) => api.execute("card", input, undefined, undefined, ctx);
}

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
    on(event) {
      assert.fail("Unexpected art delivery hook: " + event);
    },
    registerTool(t) {
      tool = t;
    },
    getSettings: () => ({}),
  });
  const run = (params) =>
    tool.execute("split", params, undefined, undefined, ctx);
  const call = async (params) => (await run(params)).details;
  const bytes = (path) => readFileSync(join(cwd, path));
  return { cwd, ctx, file, reference, call, run, png, bytes };
}

for (const action of ["recolor", "animate"]) {
  test(
    action + " writes a PNG and preview creates a separate card",
    async (t) => {
      const { cwd, ctx, file, reference, run, bytes } = await fixture(
        t,
        "process",
      );
      const options =
        action === "recolor"
          ? { mode: "hue", targetColor: "#9933FF" }
          : { animation: "twinkle", frames: 6, duration: 1 };
      const request = {
        action,
        source: reference,
        out: file("star.png"),
        ...options,
      };
      const plain = await run(request);
      assert.equal(plain.content.length, 1);
      assert.equal(plain.details.card, undefined);
      assert.equal(plain.details.preview, undefined);
      assert.match(plain.content[0].text, /^PASS\nPNG: .*star\.png/);
      assert.deepEqual(readdirSync(join(cwd, file(""))).sort(), [
        "ref.png",
        "star.png",
      ]);
      const second = await run(request);
      const png = second.details.output ?? second.details.path;
      assert.equal(second.details.card, undefined);
      const inspect = await previewTool(ctx);
      const item = await inspect(
        action === "recolor"
          ? { type: "item", source: png }
          : { type: "animated_item", source: png, frames: 6, duration: 1 },
      );
      assert.notEqual(png, request.out);
      assert.deepEqual(bytes(png), bytes(request.out));
      assert.equal(item.details.card, png.replace(/\.png$/, ".modpage.html"));
      assert.deepEqual(
        item.content.map((x) => x.type),
        ["text", "image", "text"],
      );
      assert.ok(
        item.content[2].text.includes("[Art Card](" + item.details.card + ")"),
      );
      assert.ok(item.content[2].text.includes("[Finished PNG](" + png + ")"));
      assert.doesNotMatch(
        item.content[0].text,
        /Send |Show |preview\.png|comparison\.png/,
      );
      const html = bytes(item.details.card).toString();
      assert.ok(html.includes(bytes(png).toString("base64")));
      if (action === "animate") {
        assert.match(second.content[0].text, /Frames: 6\nTicks per frame: 10/);
        assert.match(item.content[0].text, /Frame count: 6/);
        assert.match(html, /FPS/);
      }
      if (action === "animate") {
        assert.match(item.details.animationPreview, /\.preview\.apng$/);
        assert.ok(item.content[2].text.includes("[Animation preview](" + item.details.animationPreview + ")"));
        assert.ok(bytes(item.details.animationPreview).includes("acTL"));
        assert.ok(!Buffer.from(item.content[1].data, "base64").includes("acTL"));
      } else assert.equal(item.details.animationPreview, undefined);
      assert.equal(readdirSync(join(cwd, file(""))).length, action === "animate" ? 5 : 4);
    },
  );
}

test("the APNG uses the first moving action and keeps previous exports intact", async (t) => {
  const { ctx, file, cwd, bytes, reference } = await fixture(t, "preview");
  const inspect = await previewTool(ctx);
  const args = {
    type: "animation", source: reference, frames: 4, duration: 0.6,
    actions: { Standing: [0], Jump: [2, 3, 1], Other: [0, 1] },
  };
  const r = await inspect(args);
  assert.equal(r.details.animationPreview, file("ref.preview.apng"));
  const png = bytes(r.details.animationPreview);
  assert.equal(png.readUInt32BE(png.indexOf("acTL") + 4), 3);
  const d = png.indexOf("fcTL") + 24;
  assert.equal(png.readUInt16BE(d) / png.readUInt16BE(d + 2), 0.2);
  assert.match(bytes(r.details.card).toString(), /Other/);
  const second = await inspect(args);
  assert.notEqual(second.details.animationPreview, r.details.animationPreview);
  assert.deepEqual(bytes(r.details.animationPreview), png);
  assert.ok(second.content.at(-1).text.includes(second.details.animationPreview));
  const single = await inspect({ ...args, actions: { Standing: [0] } });
  assert.equal(single.details.animationPreview, undefined);
  assert.equal(readdirSync(join(cwd, file(""))).filter(f => f.endsWith(".apng")).length, 2);
});

test("an existing card stays intact and a packaged PNG keeps its card outside the package", async (t) => {
  const { cwd, ctx, file, reference, call, bytes } = await fixture(
    t,
    "process",
  );
  mkdirSync(join(cwd, "tools"));
  writeFileSync(
    join(cwd, "tools/find-game-asset-worker.ts"),
    'import {parentPort} from "node:worker_threads"; parentPort.postMessage({});',
  );
  const target = "your_mods/Star/pack/Content/Images/Item_75.png";
  const previous = file("Item_75.modpage.html");
  writeFileSync(join(cwd, previous), "prior card");
  const params = {
    action: "recolor",
    source: reference,
    out: target,
    mode: "hue",
    targetColor: "#6789ab",
  };
  const png = await call(params);
  assert.equal(png.path, target);
  const inspect = await previewTool(ctx);
  const { details: result } = await inspect({ type: "item", source: target });
  assert.equal(result.path, target);
  assert.equal(bytes(previous).toString(), "prior card");
  assert.match(result.card, /\.preview\/Item_75_[\da-f-]{36}\.modpage\.html$/);
  assert.deepEqual(
    readdirSync(join(cwd, "your_mods/Star/pack/Content/Images")),
    ["Item_75.png"],
  );
});

test("preview publishes only the card and links the existing PNG", async (t) => {
  const { cwd, ctx, file, run, bytes, png } = await fixture(t, "preview");
  t.mock.method(globalThis, "fetch", () => assert.fail("network"));
  const source = "your_mods/Star/src/Star/Red (A)#1.png";
  const original = png(22, 30);
  mkdirSync(join(cwd, "your_mods/Star/src/Star"), { recursive: true });
  writeFileSync(join(cwd, source), original);
  const input = { type: "item", source };
  const { details, content } = await run(input);
  assert.equal(details.path, source);
  assert.equal(details.card, file("Red (A)#1.modpage.html"));
  assert.deepEqual(
    content.map((x) => x.type),
    ["text", "image", "text"],
  );
  assert.match(content[0].text, /^PASS/);
  assert.equal(
    content[2].text.slice(content[2].text.indexOf("[Art Card]")),
    "[Art Card](your_mods/Star/.preview/Red%20%28A%29%231.modpage.html)\n\n[Finished PNG](your_mods/Star/src/Star/Red%20%28A%29%231.png)",
  );
  const html = bytes(details.card).toString();
  assert.ok(html.includes(original.toString("base64")));
  assert.doesNotMatch(html, />Original</);
  assert.deepEqual(readdirSync(join(cwd, file(""))).sort(), [
    "Red (A)#1.modpage.html",
    "ref.png",
  ]);
  const again = await run(input);
  assert.notEqual(again.details.card, details.card);
  assert.deepEqual(bytes(source), original);
  assert.equal(bytes(details.card).toString(), html);
  await assert.rejects(
    run({ ...input, out: file("unused.png") }),
    /INVALID_ACTION/,
  );
  writeFileSync(join(cwd, file("bad.png")), "broken");
  await assert.rejects(run({ ...input, source: file("bad.png") }), /PNG/i);
  assert.equal(
    readdirSync(join(cwd, file(""))).some((f) => f.startsWith("bad.modpage")),
    false,
  );
  assert.equal(ctx.ui.confirm.mock.callCount(), 0);
  await assert.rejects(
    run({ ...input, source: "your_mods/Other/icon.png" }),
    /INVALID_PATH/,
  );
  const { run: processPNG } = await fixture(t, "process");
  for (const action of ["recolor", "animate"])
    await assert.rejects(processPNG({ action, source }), /INVALID_PATH/);
});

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
  assert.equal(loop.preview, undefined);
  assert.equal(ctx.ui.confirm.mock.callCount(), 0);
  await assert.rejects(
    call({ ...change, out: "your_mods/Other/x.png" }),
    /INVALID_PATH/,
  );
});
