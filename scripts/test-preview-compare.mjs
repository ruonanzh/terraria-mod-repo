import assert from "node:assert/strict";
import test from "node:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import register from "../.pi/extensions/preview-2d-asset.ts";
import { decodePng, encodePng } from "../.pi/lib/art-png.ts";

function setup(t, width = 52, height = 52) {
  const cwd = mkdtempSync(join(tmpdir(), "compare-png-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const cache = join(cwd, ".preview", "terraria-assets-v1"),
    modPath = "your_mods/Example";
  mkdirSync(cache, { recursive: true });
  mkdirSync(join(cwd, "tools"));
  mkdirSync(join(cwd, modPath, "pack/Content/Images"), { recursive: true });
  const png = (w, h, color) =>
    encodePng({
      width: w,
      height: h,
      rgba: Buffer.alloc(w * h * 4, Buffer.from(color)),
    });
  const compareKey = "Images/Inventory_Back";
  writeFileSync(
    join(cache, "Inventory_Back_12345678.png"),
    png(width, height, [63, 65, 151, 255]),
  );
  writeFileSync(
    join(cwd, "tools/find-game-asset-worker.ts"),
    `
    import { parentPort, workerData } from "node:worker_threads";
    import { join } from "node:path";
    const { cwd, params } = workerData;
    if (params.action !== "extract" || params.source !== "vanilla") throw Error("unexpected request");
    parentPort.postMessage(params.key === "Images/Inventory_Back"
      ? {item:{png:join(cwd,".preview/terraria-assets-v1/Inventory_Back_12345678.png")}} : {});
  `,
  );
  let tool;
  register({
    registerTool(t) {
      tool = t;
    },
  });
  const run = (p, bound = true, signal) =>
    tool.execute("test", { type: "image", ...p }, signal, undefined, {
      cwd,
      sessionManager: {
        getEntries: () =>
          bound
            ? [{ type: "custom", customType: "mod", data: { modPath } }]
            : [],
      },
    });
  function input(w, h, source = modPath + "/draft.png") {
    const bytes = png(w, h, [123, 231, 190, 255]);
    writeFileSync(join(cwd, source), bytes);
    return { source, bytes };
  }
  return { run, tool, cwd, input, compareKey, modPath };
}
function view(result) {
  assert.deepEqual(
    result.content.map((c) => c.type),
    ["text", "image"],
  );
  assert.equal(result.details.card, undefined);
  return decodePng(Buffer.from(result.content[1].data, "base64"));
}
const px = (image, x, y) => image.rgba.readUInt32BE(4 * (image.width * y + x));

test("compareKey returns one labeled pair at a common scale without saving the pair", async (t) => {
  const { run, input, compareKey, cwd, modPath } = setup(t);
  const { source, bytes } = input(52, 52);
  const out = modPath + "/copy.png";
  const result = await run({ source, compareKey, out });
  const image = view(result);
  assert.deepEqual([image.width, image.height], [528, 260]);
  assert.equal(px(image, 0, 0), 0x3f4197ff);
  assert.equal(px(image, 263, 2), 0);
  assert.equal(px(image, 527, 259), 0x7be7beff);
  assert.match(
    result.content[0].text,
    /Left: Comparison texture \(Images\/Inventory_Back\).*Right: your_mods\/Example\/draft.png.*Comparison size: 52 × 52 px.*Input size: 52 × 52 px.*5×.*Input pixel grid: Consistent 2 × 2/s,
  );
  assert.doesNotMatch(
    result.content[0].text,
    /Color changes|Changed pixels|Art Card/,
  );
  assert.deepEqual(readFileSync(join(cwd, out)), bytes);
  assert.deepEqual(readFileSync(join(cwd, source)), bytes);
});

test("different dimensions stay proportional, even for a local attachment without a project", async (t) => {
  const { run, input, cwd, compareKey } = setup(t);
  const { source } = input(22, 26, "attached image.png");
  const result = await run({ source: join(cwd, source), compareKey }, false);
  const im = view(result);
  assert.deepEqual([im.width, im.height], [378, 260]);
  assert.equal(px(im, 268, 64), 0);
  assert.equal(px(im, 268, 65), 0x7be7beff);
  assert.equal(px(im, 377, 194), 0x7be7beff);
  assert.equal(px(im, 377, 195), 0);
  assert.match(result.content[0].text, /52 × 52.*22 × 26.*5×/s);
});

test("long sheets share a bounded preview and keep the last row", async (t) => {
  const { run, input, compareKey } = setup(t, 200, 3200);
  const { source } = input(800, 400);
  const result = await run({ source, compareKey });
  const im = view(result);
  assert.equal(im.height, 1600);
  assert.equal(px(im, 0, 1599), 0x3f4197ff);
  assert.equal(px(im, im.width - 1, 800), 0x7be7beff);
  assert.match(result.content[0].text, /50%/);
});

test("no comparison or missing comparison leaves the input preview usable", async (t) => {
  const { run, tool, input, compareKey } = setup(t);
  const { source } = input(52, 52);
  const plain = await run({ source });
  assert.equal(view(plain).width, 260);
  const unavailable = await run({ source, compareKey: "Images/Missing" });
  assert.deepEqual(unavailable.content[1], plain.content[1]);
  assert.match(
    unavailable.content[0].text,
    /^PASS.*NOTE: .*unavailable.*input PNG only/s,
  );
  assert.match(plain.content[0].text, /Input size: 52 × 52 px/);
  assert.doesNotMatch(plain.content[0].text, /Left:|NOTE:/);
  assert.ok((tool.parameters.properties ?? tool.parameters).compareKey);
  await assert.rejects(run({ source, compareKey }, true, AbortSignal.abort()), {
    name: "AbortError",
  });
});

test("a Resource Pack path supplies the key unless compareKey is explicit", async (t) => {
  const { run, input, modPath, compareKey } = setup(t);
  const { source } = input(
    52,
    52,
    modPath + "/pack/Content/Images/Inventory_Back.png",
  );
  const auto = await run({ source });
  assert.equal(view(auto).width, 528);
  assert.deepEqual((await run({ source, compareKey })).content, auto.content);
  const override = await run({ source, compareKey: "Images/Missing" });
  assert.equal(view(override).width, 260);
  assert.match(override.content[0].text, /NOTE:/);
});
