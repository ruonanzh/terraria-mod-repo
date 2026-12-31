import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { encodePng } from "../.pi/lib/art-png.ts";
import * as renderer from "../tools/art-card/render.ts";

const png = (width, height, color) =>
  encodePng({ width, height, rgba: Buffer.alloc(width * height * 4, color) });
const sheet = {
  name: "Star <test>",
  key: "Images/Item_75",
  type: "animated_item",
  original: png(22, 208, 90),
  finished: png(22, 208, 200),
  cells: Array.from({ length: 8 }, (_, i) => [0, i * 26, 22, 24]),
  states: [
    { name: "inventory", frames: [0, 1, 2, 1], threshold: 5 },
    { name: "world", frames: [3, 6], threshold: 5 },
  ],
};
const pair = { original: png(52, 52, 80), finished: png(52, 52, 92) };
const strip = { original: png(52, 416, 4), finished: png(52, 416, 56) };
const scenes = { slot: pair, world: pair, held: "pending", clipped: false };

test("animated items play both scenes together without embedding the source sheets", () => {
  const scene = { ...pair, strip };
  const html = renderer.renderComparisonCard({
    ...sheet,
    scenes: { ...scenes, slot: scene, world: scene },
  });
  for (const bytes of [strip.original, strip.finished])
    assert.equal(html.split(bytes.toString("base64")).length, 2);
  for (const bytes of [sheet.original, sheet.finished])
    assert.ok(!html.includes(bytes.toString("base64")));
  assert.equal(html.match(/class="scene strip"/g).length, 4);
  assert.doesNotMatch(
    html,
    /<details|class="native"|class="sprite"|Held preview pending/,
  );
  for (const text of [
    "Star &lt;test&gt;",
    "Images/Item_75",
    "22 × 24",
    "2 px",
    "Inventory",
    "World",
    "12 FPS",
    "0.5×",
    "2×",
    "Pause",
    "Play",
  ])
    assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /<script|<video|download=|https?:/i);
  assert.match(html, /textarea name="feedback"/);
});

test("a static item shows the slot and world drop once per side", () => {
  const html = renderer.renderComparisonCard({
    ...sheet,
    type: "item",
    cells: [[0, 0, 22, 24]],
    states: [],
    scenes,
  });
  assert.equal(html.match(/class="scene"/g).length, 4);
  assert.match(html, /Inventory slot/);
  assert.match(html, /World drop/);
  assert.doesNotMatch(
    html,
    /class="sprite"|class="native"|<details|Held preview pending|name="pose"/,
  );
  assert.match(html, /textarea name="feedback"/);
});

test("a custom action label is escaped and a single result has no original column", () => {
  const html = renderer.renderComparisonCard({
    ...sheet,
    type: "animation",
    original: undefined,
    states: [{ name: "<script>walk</script>", frames: [2, 1, 0] }],
  });
  assert.match(html, /&lt;script&gt;walk/);
  assert.match(html, /10 FPS/);
  assert.doesNotMatch(html, /<script|>Original<|Game textures unavailable/);
  assert.equal(html.split(sheet.finished.toString("base64")).length, 2);
  assert.doesNotMatch(html, /class="native"|<details/);
  assert.equal(html.match(/class="sprite"/g).length, 1);
});

test("food shows the three uses and the available scenes without cycling through them", () => {
  const html = renderer.renderComparisonCard({
    ...sheet,
    type: "food",
    original: png(28, 72, 6),
    finished: png(28, 72, 12),
    cells: [
      [0, 0, 28, 22],
      [0, 24, 28, 24],
      [0, 48, 28, 24],
    ],
    states: ["inventory", "held", "plate"].map((name, i) => ({
      name,
      frames: [i],
    })),
    scenes: { ...scenes, held: "shown", right: pair, left: pair, plate: pair },
  });
  for (const text of ["Inventory slot", "Held", "Food platter"])
    assert.ok(html.includes(text), text);
  assert.equal(html.match(/class="scene"/g).length, 6);
  assert.doesNotMatch(
    html,
    /FPS|>Pause<|>Play<|World drop|Facing left|<details|class="sprite"|name="pose"/,
  );
  assert.match(html, /28 × 22 .*28 × 24/);
});

test("food without a game stage keeps the three poses visible without controls", () => {
  const html = renderer.renderComparisonCard({
    ...sheet,
    type: "food",
    cells: [
      [0, 0, 22, 22],
      [0, 24, 22, 24],
      [0, 48, 22, 24],
    ],
    scenes: null,
  });
  assert.equal(html.match(/class="sprite"/g).length, 6);
  assert.doesNotMatch(html, /<details|class="native"|name="pose"/);
  assert.match(html, /Game textures unavailable/);
});

test("a static item still displays when game scenes are unavailable", () => {
  const html = renderer.renderComparisonCard({
    type: "item",
    name: "Gem",
    finished: pair.finished,
    cells: [[0, 0, 52, 52]],
    states: [],
    scenes: null,
  });
  assert.match(html, /Game textures unavailable/);
  assert.match(html, /52 × 52/);
  assert.doesNotMatch(html, /FPS|>Original<|>Pause</);
});

test("the editor translates art labels in both Chinese locales and keeps user text", () => {
  const file = new URL(
    "../editors/terraria_mod_page/locale.js",
    import.meta.url,
  );
  const translate = runInNewContext(
    readFileSync(file, "utf8") + "\n;translate",
  );
  assert.equal(translate("Original", "zh-CN"), "\u539f\u56fe");
  assert.equal(translate("Original", "zh-TW"), "\u539f\u5716");
  assert.equal(translate("Finished", "en-US"), "Finished");
  assert.equal(translate("Star <test>", "zh-CN"), "Star <test>");
});

test("only the feedback and player choices are saved, not the playback settings", () => {
  const element = (name, value, preview = false) => ({
    value,
    getAttribute: () => name,
    closest: (selector) => preview && selector === "[data-preview-only]",
  });
  const fields = [
    element("feedback", "Turn left"),
    element("choice", "a"),
    element("speed", "2", true),
  ];
  const noop = () => {};
  const page = { addEventListener: noop, querySelectorAll: () => fields };
  const editor = readFileSync(
    new URL("../editors/terraria_mod_page/editor.js", import.meta.url),
    "utf8",
  );
  const api = runInNewContext(editor + "\n;({ readControls, applyControls })", {
    document: { getElementById: () => page, addEventListener: noop },
    window: { addEventListener: noop },
  });
  assert.deepEqual(
    { ...api.readControls() },
    { feedback: "Turn left", choice: "a" },
  );
  api.applyControls({ feedback: "Try violet", speed: "1" });
  assert.equal(fields[0].value, "Try violet");
  assert.equal(fields[2].value, "2");
});

test("registered timing takes priority over a custom preview duration", () => {
  const html = renderer.renderComparisonCard({ ...sheet, duration: 5 });
  assert.match(html, /12 FPS/);
});
