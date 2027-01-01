import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, symlinkSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import register from "../.pi/extensions/view-world.ts";
import { decodePng } from "../.pi/lib/art-png.ts";
import { readWld, writeWld } from "../vendor/terraria-world-file/codec.mjs";
import { viewWorld } from "../tools/world/view.ts";
import { fixtureWorld, height, seed, width } from "./fixtures/world.mjs";

const base = "your_mods/test/worlds/3c73a2c1-2b3e-4150-b26c-b91ef4931a96";
const world = base + "/project.world.json";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "view-world-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const worldDir = join(root, base);
  const working = join(worldDir, "working");
  mkdirSync(working, { recursive: true });

  const original = fixtureWorld();
  const workingWorld = await readWld(original);
  const tiles = workingWorld.worldTiles.tiles;
  tiles.blockId[tiles.index(0, 0)] = 2; // Replace dirt with grass in the working copy.
  const wld = writeWld(workingWorld);
  const manifest = {
    version: 1, width, height, seed,
    working: { wld: "working/world.wld" },
    hashes: { wld: hash(original) },
    workingHashes: { wld: hash(wld) },
  };
  writeFileSync(join(working, "world.wld"), wld);
  writeFileSync(join(worldDir, "project.world.json"), JSON.stringify(manifest));
  return { root, working, worldDir };
}

function context(cwd, modPath = "your_mods/test") {
  const entries = modPath ? [{ type: "custom", customType: "mod", data: { modPath } }] : [];
  return { cwd, sessionManager: { getEntries: () => entries } };
}

function bounds({ x, y, width, height }) {
  return { x, y, width, height };
}

test("renders the entire working world to a bounded PNG without writing files", async (t) => {
  const { root, worldDir } = await setup(t);
  const view = await viewWorld(root, { world });
  assert.deepEqual(bounds(view), { x: 0, y: 0, width, height });
  const png = decodePng(view.png);
  assert.equal(png.width, 1600);
  assert.equal(png.height, Math.round(height * 1600 / width));
  assert.deepEqual(readdirSync(worldDir).sort(), ["project.world.json", "working"]);
});

test("centers the default local region and shifts custom crops inside the edges", async (t) => {
  const { root } = await setup(t);
  const view = await viewWorld(root, { world, x: 1000, y: 500 });
  assert.deepEqual(bounds(view), { x: 700, y: 320, width: 600, height: 360 });
  assert.equal(decodePng(view.png).width, 1200);

  const corner = await viewWorld(root, { world, x: 0, y: 0, width: 2, height: 1 });
  assert.deepEqual(bounds(corner), { x: 0, y: 0, width: 2, height: 1 });
  const png = decodePng(corner.png);
  assert.equal(png.width, 4);
  assert.equal(png.height, 2);
  assert.deepEqual([...png.rgba.subarray(0, 8)], [23, 178, 77, 255, 23, 178, 77, 255]);
});

test("rejects invalid coordinates, dimensions and non-project paths", async (t) => {
  const { root } = await setup(t);
  for (const args of [{ x: 1 }, { width: 2 }, { x: 2, y: 2, width: 0 }, { x: 1.2, y: 2 }, { x: width, y: 0 }]) {
    await assert.rejects(viewWorld(root, { world, ...args }), /coordinate|dimensions|bounds/i);
  }
  await assert.rejects(viewWorld(root, { world: "." }));
});

test("returns visible PNG content through the registered Pi tool", async (t) => {
  const { root } = await setup(t);
  let tool;
  register({ registerTool(value) { tool = value; } });
  assert.equal(tool.name, "view_world");
  const result = await tool.execute("view", { world, x: 0, y: 0, width: 2, height: 1 }, undefined, undefined, context(root, null));
  assert.deepEqual(result.details, { x: 0, y: 0, width: 2, height: 1 });
  assert.match(result.content[0].text, /^PASS/);
  assert.ok(result.content[0].text.includes(`[Open in World Editor](${world})`));
  assert.doesNotMatch(result.content[0].text, /World PNG/);
  const image = result.content[1];
  assert.equal(image.type, "image");
  assert.equal(image.mimeType, "image/png");
  const png = decodePng(Buffer.from(image.data, "base64"));
  assert.equal(png.width, 4);
  assert.equal(png.height, 2);
});

test("view_world saves exactly the displayed PNG and links the actual file on conflict", async (t) => {
  const { root } = await setup(t);
  let tool;
  register({ registerTool(value) { tool = value; } });
  assert.ok((tool.parameters.properties ?? tool.parameters).out);
  const view = (out, x = 0) => tool.execute("view", { world, x, y: 0, width: 2, height: 1, out }, undefined, undefined, context(root));
  const out = "your_mods/test/.preview/map (1).png";
  const first = await view(out);
  const original = Buffer.from(first.content[1].data, "base64");
  assert.deepEqual(readFileSync(join(root, out)), original);
  assert.ok(first.content[0].text.includes("[World PNG](your_mods/test/.preview/map%20%281%29.png)"));
  assert.ok(first.content[0].text.includes(`[Open in World Editor](${world})`));
  const second = await view(out, 100);
  assert.match(second.details.output, /^your_mods\/test\/\.preview\/map \(1\)_[0-9a-f-]{36}\.png$/);
  assert.ok(second.content[0].text.includes("NOTE: OUTPUT_CONFLICT. Renamed to " + second.details.output));
  assert.ok(second.content[0].text.includes(second.details.output.slice(-40) + ")"));
  assert.deepEqual(readFileSync(join(root, out)), original);
  assert.deepEqual(readFileSync(join(root, second.details.output)), Buffer.from(second.content[1].data, "base64"));
  for (const bad of ["your_mods/other/map.png", "your_mods/test/../map.png", "your_mods/test/map.txt"]) {
    await assert.rejects(view(bad));
  }
});

test("a selected world can publish previews in the bound project without following linked worlds", async t => {
  const { root, worldDir } = await setup(t);
  let tool;
  register({ registerTool(value) { tool = value; } });
  const args = { world: base + "/project.world.json", x: 0, y: 0, out: "your_mods/test/.preview/one.png" };
  await assert.rejects(tool.execute("view", args, undefined, undefined, context(root, null)));
  mkdirSync(join(root, "your_mods/other"));
  await assert.rejects(tool.execute("view", args, undefined, undefined, context(root, "your_mods/other")));
  const result = await tool.execute("view", args, undefined, undefined, context(root));
  assert.equal(result.details.output, args.out);
  assert.ok(result.content[0].text.includes(`[Open in World Editor](${args.world})`));
  const linked = "your_mods/test/worlds/aba7f190-4225-4f49-a4a0-462e67a2fdef";
  symlinkSync(worldDir, join(root, linked), "junction");
  await assert.rejects(viewWorld(root, { world: linked + "/project.world.json" }), /LINK/);
});

test("registered world previews preserve errors and never publish a cancelled result", async t => {
  const { root } = await setup(t);
  let tool;
  register({ registerTool(value) { tool = value; } });
  const out = "your_mods/test/.preview/invalid.png";
  const view = (x, signal) => tool.execute("view", { world, x, y: 0, out }, signal, undefined, context(root));
  await assert.rejects(view(width), /out of world bounds/);
  await assert.rejects(view(0, AbortSignal.abort()), { name: "AbortError" });
  assert.deepEqual(readdirSync(join(root, "your_mods/test")), ["worlds"]);
});

test("texture defaults to spawn, returns its PNG and reports fallback textures", async t => {
  const { root } = await setup(t);
  let tool;
  register({ registerTool(v) { tool = v; } });
  const execute = args => tool.execute("texture", { world, mode: "texture", ...args }, undefined, undefined, context(root));
  const out = "your_mods/test/.preview/spawn.png";
  const first = await execute({ out });
  assert.deepEqual(bounds(first.details), { x: 73, y: 291, width: 100, height: 60 });
  assert.match(first.content[0].text, /approximate lighting/);
  assert.match(first.content[0].text, /overlays and particle effects/i);
  assert.ok(first.content[0].text.includes(`[Open in World Editor](${world})`));
  const png = decodePng(readFileSync(join(root, out)));
  assert.deepEqual([png.width, png.height], [1600, 960]);
  const second = await execute({ x: 0, y: 0, width: 2, height: 3, fullBright: true, out });
  assert.match(second.content[0].text, /full brightness/);
  assert.match(second.content[0].text, /overlays and particle effects/i);
  assert.match(second.content[0].text, /textures are unavailable/);
  assert.match(second.content[0].text, /OUTPUT_CONFLICT/);
  assert.deepEqual(readFileSync(join(root, second.details.output)), Buffer.from(second.content[1].data, "base64"));
  const large = await viewWorld(root, { world, mode: "texture", width: 200 });
  const scaled = decodePng(large.png);
  assert.deepEqual([scaled.width, scaled.height], [1600, 480]);
});

test("one call saves native-resolution texture and sends only the downscaled preview", async t => {
  const { root } = await setup(t);
  let tool;
  register({ registerTool(value) { tool = value; } });
  const args = { world, x: 3292, y: 365, mode: "texture", width: 192, height: 88 };
  const out = "your_mods/test/.preview/castle.png";
  const view = options => tool.execute("hd", options, undefined, undefined, context(root));
  const dimensions = png => [png.readUInt32BE(16), png.readUInt32BE(20)];
  const chat = result => dimensions(Buffer.from(result.content[1].data, "base64"));
  const result = await view({ ...args, out });
  assert.deepEqual(dimensions(readFileSync(join(root, out))), [3072, 1408]);
  assert.deepEqual(chat(result), [1024, 469]);
  assert.match(result.content[0].text, /Saved PNG: 3072 x 1408 pixels/);
  assert.match(result.content[0].text, /Chat preview: 1024 x 469 pixels/);
  assert.equal(result.content.filter(c => c.type === "image").length, 1);
  assert.equal(result.details.output, out);
  assert.deepEqual(chat(await view(args)), [1024, 469]);
  const map = await view({ world, out: "your_mods/test/.preview/map.png" });
  assert.deepEqual(dimensions(readFileSync(join(root, map.details.output))), [1600, 457]);
  assert.deepEqual(chat(map), [1024, 292]);
  assert.deepEqual(chat(await view({ world })), [1024, 292]);
  assert.equal(readdirSync(join(root, "your_mods/test/.preview")).length, 2);
});

test("oversized texture exports respect the pixel budget without changing the requested bounds", async t => {
  const { root } = await setup(t);
  let tool;
  register({ registerTool(value) { tool = value; } });
  const out = "your_mods/test/.preview/large.png";
  const r = await tool.execute("large", { world, mode:"texture", width:360, height:220, fullBright:true, out }, undefined, undefined, context(root));
  const b = readFileSync(join(root, out));
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
  assert.ok(w * h <= 16777216 && w * h > 16750000);
  assert.ok(Math.abs(w / h - 360 / 220) < 0.001);
  assert.deepEqual([r.details.width, r.details.height], [360, 220]);
});
