import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createContext, runInContext } from "node:vm";
import "../editors/world_editor/viewport.js";

const {
  openView, fitWorld, centerSpawn, centerTile, resize, restoreView, pan, zoomAt, tileAt, mapPoint,
  selectionBounds, chestMarker, chestAt,
} = globalThis.WorldViewport;
const world = { width: 4200, height: 1200, spawn: { x: 2000, y: 340 } };
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.000001, `${actual} differs from ${expected}`);

test("opens centered on the spawn tile at a readable scale", () => {
  const view = openView(world, 320, 550);
  assert.equal(view.scale, 2);
  assert.deepEqual(tileAt(view, 160, 275), world.spawn);
  assert.deepEqual(mapPoint(view, 2000.5, 340.5), { x: 160, y: 275 });
});

test("fit contains the map, persists through a resize, and can recenter on spawn", () => {
  for (const [width, height] of [[320, 550], [1280, 640], [720, 130]]) {
    const fit = resize(fitWorld(openView(world, 320, 550)), width, height);
    const start = mapPoint(fit, 0, 0);
    const end = mapPoint(fit, world.width, world.height);
    assert.ok(start.x >= 0 && start.y >= 0 && end.x <= width && end.y <= height);
    near(start.x + end.x, width);
    near(start.y + end.y, height);
    const spawn = centerSpawn(fit);
    assert.equal(spawn.scale, 2);
    assert.deepEqual(tileAt(spawn, width / 2, height / 2), world.spawn);
  }
});

test("zoom preserves the map point under the cursor and limits scale", () => {
  const original = openView(world, 960, 640);
  const cursor = { x: 333, y: 520 };
  const tile = tileAt(original, cursor.x, cursor.y);
  const closer = zoomAt(original, cursor.x, cursor.y, 1.41);
  assert.deepEqual(tileAt(closer, cursor.x, cursor.y), tile);
  near(closer.scale, original.scale * 1.41);
  const restored = zoomAt(closer, cursor.x, cursor.y, 1 / 1.41);
  near(restored.centerX, original.centerX);
  near(restored.centerY, original.centerY);
  assert.equal(zoomAt(original, 480, 320, 100).scale, 16);
  assert.equal(zoomAt(original, 480, 320, 0.00001).scale, fitWorld(original).scale);
});

test("panning moves visible tiles, clamps to world edges, and stays stable after resizing", () => {
  const original = openView(world, 320, 550);
  const shifted = pan(original, -17, 200);
  assert.deepEqual(tileAt(shifted, 160, 275), { x: world.spawn.x + 9, y: world.spawn.y - 100 });
  const resized = resize(shifted, 640, 400);
  assert.deepEqual(tileAt(resized, 320, 200), tileAt(shifted, 160, 275));
  const edge = pan(shifted, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
  assert.deepEqual(tileAt(edge, 160, 275), { x: 0, y: 0 });
  assert.equal(tileAt(edge, 159, 275), null);
  assert.equal(tileAt(edge, 160, 274), null);
});

test("resize clamps a custom zoom to the new fit limit", () => {
  const small = pan(fitWorld(openView(world, 320, 550)), 1, 0);
  const large = resize(small, 1280, 880);
  assert.equal(large.scale, fitWorld(large).scale);
  near(small.centerX, large.centerX);
});

test("refresh retains a fractional view center and zoom or restores fit at the current dimensions", () => {
  const original = openView(world, 320, 550);
  const moved = pan(zoomAt(original, 160, 275, 1.41), 17, -32);
  const updated = openView({ ...world, spawn: { x: 12, y: 12 } }, 640, 480);
  const restored = restoreView(updated, moved);
  assert.deepEqual([restored.centerX, restored.centerY, restored.scale], [moved.centerX, moved.centerY, moved.scale]);
  assert.deepEqual(restoreView(updated, fitWorld(original)), fitWorld(updated));
});

test("edge tiles use half-open bounds and spawn at a corner is still centered", () => {
  const view = openView({ ...world, spawn: { x: 0, y: 0 } }, 320, 550);
  assert.deepEqual(mapPoint(view, 0.5, 0.5), { x: 160, y: 275 });
  const topLeft = mapPoint(view, 0, 0);
  const bottomRight = mapPoint(view, world.width, world.height);
  assert.deepEqual(tileAt(view, topLeft.x, topLeft.y), { x: 0, y: 0 });
  assert.deepEqual(tileAt(view, bottomRight.x - 1, bottomRight.y - 1), { x: world.width - 1, y: world.height - 1 });
  assert.equal(tileAt(view, bottomRight.x, bottomRight.y), null);
});

test("selection bounds include both endpoint tiles and are independent of drag direction", () => {
  const start = { x: 72, y: 41 };
  const end = { x: 68, y: 44 };
  const rectangle = { x: 68, y: 41, width: 5, height: 4 };
  assert.deepEqual(selectionBounds(start, end), rectangle);
  assert.deepEqual(selectionBounds(end, start), rectangle);
  assert.deepEqual(selectionBounds(start, start), { ...start, width: 1, height: 1 });
});

test("selection drags can clamp an endpoint to the world edge", () => {
  const view = fitWorld(openView(world, 320, 550));
  assert.equal(tileAt(view, -20, 900), null);
  assert.deepEqual(tileAt(view, -20, 900, { clampToWorld: true }), { x: 0, y: world.height - 1 });
  assert.deepEqual(tileAt(view, 990, -30, { clampToWorld: true }), { x: world.width - 1, y: 0 });
});

test("jump centers a bounded tile at readable zoom and resets fit", () => {
  const fit = fitWorld(openView(world, 320, 550));
  const target = { x: 4199, y: 0 };
  const view = centerTile(fit, target);
  assert.deepEqual(tileAt(view, 160, 275), target);
  assert.equal(view.scale, 2);
  assert.equal(view.fitted, false);
  assert.equal(centerTile(view, { x: 4200, y: 0 }), view);
  assert.equal(centerTile(view, { x: 0.5, y: 0 }), view);
  const closer = zoomAt(view, 160, 275, 2);
  assert.equal(centerTile(closer, { x: 0, y: 0 }).scale, closer.scale);
});

test("chest hit testing matches visible markers and skips crowded overview markers", () => {
  const view = openView(world, 320, 550);
  const chests = [{ x: 1991, y: 344, width: 3, height: 2 }, { x: 1994, y: 344, width: 2, height: 2 }];
  const first = chestMarker(view, chests[0]);
  const second = chestMarker(view, chests[1]);
  assert.deepEqual({ x: first.x, y: first.y }, mapPoint(view, 1992.5, 345));
  assert.equal(chestAt(view, chests, first.x + 1, first.y), chests[0]);
  assert.equal(chestAt(view, chests, second.x, second.y), chests[1]);
  assert.equal(chestAt(view, chests, 160, 275), null);
  assert.equal(chestMarker(fitWorld(view), chests[0]), null);
});

const editorSource = (file) => readFileSync(new URL(`../editors/world_editor/${file}`, import.meta.url), "utf8");

test("jump and agent actions can run in a sandbox without allow-forms", () => {
  const html = editorSource("index.html");
  assert.doesNotMatch(html, /<form\b/i);
  assert.match(html, /<button type="button" id="jump"/);
  assert.match(html, /<button type="button" id="send-to-agent"/);
});

function editorContext() {
  const elements = new Map();
  const element = () => ({
    getContext: () => null,
    style: {},
    events: new Map(),
    addEventListener(type, callback) { this.events.set(type, callback); },
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    setPointerCapture() {},
    setAttribute() {},
    removeAttribute() {},
    focus() {},
    toggleAttribute() {},
    replaceChildren() {},
    append() {},
  });
  const context = createContext({
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, element());
        return elements.get(id);
      },
      addEventListener() {},
      createElement: element,
    },
    window: {
      parent: {},
      events: new Map(),
      addEventListener(type, callback) { this.events.set(type, callback); },
    },
    WorldSave: { create: (options) => {
      context.saveOptions = options;
      return {
        save: (operations) => context.saveOperations(operations),
        guard: async () => true,
        receive: () => false,
        check: () => context.saveOptions.onState({ status: "stale", code: "WORLD_CHANGED" }),
      };
    } },
    WorldAgent: { create: () => ({ receive: () => false, send: (message) => context.sendInstruction(message) }) },
    TerrariaPalette: { create: ({ onChange }) => {
      context.paletteChanged = onChange;
      return {
      setEnabled() {}, setHistory() {}, setMode() {},
      select: (...args) => context.onMaterial?.(...args),
      getSettings: () => context.settings ?? { layer: "tile", id: 1, size: 1 },
      };
    } },
    ResizeObserver: class { observe() {} },
    requestAnimationFrame: () => 1,
    setTimeout, clearTimeout,
  });
  runInContext(editorSource("viewport.js"), context);
  runInContext(editorSource("edit-gestures.js"), context);
  runInContext(editorSource("editor.js"), context);
  return { context, elements };
}

test("terrain names refresh between English and both Chinese locales", () => {
  const { context } = editorContext();
  for (const locale of ["en-US", "zh-CN", "zh-TW", "en-US"]) {
    context.locale = locale;
    const label = runInContext(`
      language = locale;
      terrainLabel(["Living Wood", "\u751f\u547d\u6728"], 191)
    `, context);
    assert.equal(label, locale === "en-US" ? "Living Wood" : "\u751f\u547d\u6728");
    assert.equal(runInContext("terrainLabel(null, 700)", context), "#700");
  }
});

test("a chest inspection opens its inventory and selects the full footprint for the agent", () => {
  const { context, elements } = editorContext();
  runInContext(`
    view = openView({ width: 80, height: 60, spawn: { x: 30, y: 30 } }, 320, 550);
    const chest = { x: 21, y: 31, width: 3, height: 2, name: "", items: [{ id: 8, quantity: 3 }] };
    chests = [chest];
    let posted;
    decoder = { postMessage(data) { posted = data; } };
    inspectAt(chestMarker(view, chest));
    receiveInspection({ ...posted, chest, tile: { active: true, type: 88, wall: 0, liquid: 0 } });
  `, context);
  assert.equal(elements.get("inspector").hidden, false);
  assert.equal(elements.get("chest-items").hidden, false);
  assert.equal(elements.get("agent-form").hidden, false);
  assert.match(elements.get("selection-summary").textContent, /3 × 2 .*X 21 .*Y 31/);
});

test("brush gestures keep the view and existing selection and post one continuous stroke", () => {
  const { context, elements } = editorContext();
  const posted = [];
  context.capture = (message) => posted.push(message);
  runInContext(`
    view = openView({ width: 400, height: 300, spawn: { x: 100, y: 100 } }, 320, 550);
    selection = { x: 99, y: 99, width: 2, height: 2 };
    decoder = { postMessage: capture };
    initialized = true;
    setMode("brush");
  `, context);
  const map = elements.get("map");
  const event = { button: 0, pointerId: 1, pointerType: "mouse", clientX: 160, clientY: 275 };
  map.events.get("pointerdown")(event);
  map.events.get("pointermove")({ ...event, clientX: 166 });
  map.events.get("pointerup")({ ...event, type: "pointerup", clientX: 168 });
  map.events.get("lostpointercapture")({ ...event, type: "lostpointercapture", clientX: 168 });
  assert.deepEqual(posted.map(({ action }) => action), ["begin", "paint", "paint", "paint", "paint", "paint", "end"]);
  assert.deepEqual(posted.filter(({ operation }) => operation).map(({ operation }) => operation.x), [100, 101, 102, 103, 104]);
  assert.equal(runInContext("view.centerX", context), 100.5);
  assert.equal(runInContext("selection.x", context), 99);
  assert.equal(elements.get("reload").disabled, true);
});

test("rejected operations keep an earlier draft guarded", () => {
  const { context, elements } = editorContext();
  runInContext(`
    initialized = true;
    artwork = { getContext: () => ({}) };
    editRequests.add(1);
    receiveEdit({ id: 1, canUndo: true, canRedo: false, dirty: true });
    editRequests.add(2);
    receiveEdit({ id: 2, error: "Unsupported tile type" });
  `, context);
  assert.equal(elements.get("reload").disabled, true);
  assert.equal(runInContext("canUndo", context), true);
  const editStatus = elements.get("edit-status");
  assert.equal(editStatus.textContent, "Could not complete the edit. Draft changes in this tab.");
  assert.equal(editStatus.title, editStatus.textContent);
  runInContext("diskChanged = true; updateControls()", context);
  assert.match(elements.get("external-change").textContent, /world changed on disk.*discards your unsaved edits/);
  runInContext(`
    editRequests.add(3);
    receiveEdit({ id: 3, canUndo: false, canRedo: true, dirty: false });
  `, context);
  assert.equal(elements.get("reload").disabled, false);
});

test("fill uses an existing selection and the eyedropper reads the chosen layer", () => {
  const { context, elements } = editorContext();
  const posted = [];
  const picked = [];
  context.capture = (message) => posted.push(message);
  context.onMaterial = (...args) => { picked.push(args); return args[1] === 6; };
  context.settings = { layer: "wall", id: 4, size: 1, amount: 255 };
  runInContext(`
    view = openView({ width: 400, height: 300, spawn: { x: 100, y: 100 } }, 320, 550);
    selection = { x: 99, y: 99, width: 3, height: 3 };
    decoder = { postMessage: capture };
    setMode("fill");
  `, context);
  const map = elements.get("map");
  const event = { button: 0, pointerId: 1, pointerType: "mouse", clientX: 160, clientY: 275 };
  map.events.get("pointerdown")(event);
  map.events.get("pointerup")({ ...event, type: "pointerup" });
  assert.deepEqual({ ...posted[0].operation }, { layer: "wall", id: 4, amount: undefined, x: 99, y: 99, width: 3, height: 3 });
  runInContext('setMode("picker")', context);
  map.events.get("pointerdown")(event);
  context.inspected = { ...posted.at(-1), tile: { active: true, type: 1, wall: 6, liquid: 0 } };
  runInContext("receiveInspection(inspected)", context);
  assert.deepEqual(picked, [["wall", 6, undefined]]);
  assert.equal(runInContext("mode", context), "brush");
  assert.equal(runInContext("selection.width", context), 3);
  runInContext('setMode("picker")', context);
  map.events.get("pointerdown")(event);
  context.inspected = { ...posted.at(-1), tile: { active: true, type: 1, wall: 999, liquid: 0 } };
  runInContext("receiveInspection(inspected)", context);
  assert.equal(runInContext("mode", context), "picker");
  assert.equal(elements.get("edit-status").textContent, "This material is unavailable for painting.");
});

test("brush footprint reflects the current clipped size and zoom and hides on leave or mode change", () => {
  const { context, elements } = editorContext();
  runInContext(`
    view = openView({ width: 400, height: 300, spawn: { x: 100, y: 100 } }, 320, 550);
    setMode("brush");
  `, context);
  const map = elements.get("map");
  const move = { pointerId: 1, pointerType: "mouse", clientX: 160, clientY: 275 };
  map.events.get("pointermove")(move);
  const footprint = runInContext("brushFootprint", context);
  assert.equal(footprint.id, "brush-footprint");
  assert.equal(footprint.hidden, false);
  assert.equal(footprint.style.width, "2px");
  assert.equal(footprint.style.pointerEvents, "none");
  context.settings = { layer: "tile", id: 1, size: 3 };
  context.paletteChanged();
  assert.equal(footprint.style.width, "6px");
  runInContext("zoomCenter(2)", context);
  assert.equal(footprint.style.width, "12px");
  map.events.get("pointerleave")();
  assert.equal(footprint.hidden, true);
  runInContext('setMode("eraser")', context);
  map.events.get("pointermove")(move);
  assert.equal(footprint.hidden, false);
  runInContext('setMode("picker")', context);
  assert.equal(footprint.hidden, true);
});

test("a file change on a clean map prompts without loading, and refresh is offered for a dirty map", () => {
  const { context, elements } = editorContext();
  runInContext(`
    initialized = true;
    loadMap = () => { throw new Error("Unexpected automatic reload"); };
    window.events.get("message")({ source: window.parent, data: { type: "editor:fileChanged" } });
  `, context);
  assert.equal(elements.get("external-change").hidden, false);
  runInContext("dirty = true; updateControls()", context);
  assert.equal(elements.get("reload").disabled, false);
  assert.equal(elements.get("save-world").disabled, true);
  assert.equal(runInContext("dirty", context), true);
  let loads = 0;
  context.refresh = () => { loads++; };
  runInContext("loadMap = refresh", context);
  elements.get("refresh-external").events.get("click")();
  assert.equal(loads, 1);
});

test("a selection send waits for the worker draft and save, deduplicates clicks, and respects failures", async () => {
  const { context, elements } = editorContext();
  const posted = [];
  const sent = [];
  context.capture = (message) => posted.push(message);
  context.sendInstruction = (message) => sent.push(message);
  let success = false;
  let saves = 0;
  context.saveOperations = async (operations) => {
    assert.equal(operations.length, 1);
    saves++;
    return success;
  };
  runInContext(`
    writable = canApply = initialized = dirty = canUndo = true;
    worldPath = "world.json";
    selection = { x: 10, y: 12, width: 3, height: 4 };
    view = openView({ width: 100, height: 100, spawn: { x: 20, y: 20 } }, 320, 550);
    decoder = { postMessage: capture };
    agentDraft.value = "Inspect this area";
    renderAgent();
  `, context);
  assert.equal(elements.get("send-to-agent").disabled, false);
  for (const expected of [0, 1]) {
    success = expected === 1;
    const sending = runInContext("sendToAgent()", context);
    await runInContext("sendToAgent()", context);
    assert.equal(posted.length, expected + 1);
    assert.equal(posted.at(-1).action, "draft");
    assert.equal(sent.length, 0);
    context.reply = { id: posted.at(-1).id, operations: [{ layer: "tile" }] };
    runInContext("receiveEdit(reply)", context);
    await sending;
    assert.equal(sent.length, expected);
    if (!success) {
      assert.equal(runInContext("dirty && canUndo", context), true);
      assert.equal(elements.get("save-world").disabled, false);
    }
  }
  assert.equal(saves, 2);
  assert.equal(sent[0].draft, "Inspect this area");
});

test("a new accepted edit or an external change clears the previous save status", () => {
  const { context, elements } = editorContext();
  runInContext(`
    artwork = { getContext: () => ({ putImageData() {} }) };
    globalThis.ImageData = class {};
    saveNotice = "saved";
    updateControls();
  `, context);
  assert.equal(elements.get("save-status").textContent, "World saved.");
  runInContext(`
    editRequests.add(1);
    receiveEdit({ id: 1, dirty: true, patch: { x: 2, y: 2, width: 1, height: 1, pixels: new ArrayBuffer(4) } });
  `, context);
  assert.equal(elements.get("save-status").hidden, true);
  runInContext(`
    saveNotice = "saveFailed";
    updateControls();
    void worldSave.check();
  `, context);
  assert.equal(elements.get("save-status").hidden, true);
  assert.equal(elements.get("external-change").hidden, false);
});

test("the eyedropper selects tile zero and framed tiles and retains the sampled liquid amount", () => {
  const { context, elements } = editorContext();
  const posted = [];
  const picked = [];
  context.capture = (message) => posted.push(message);
  context.onMaterial = (...args) => { picked.push(args); return true; };
  runInContext(`
    view = openView({ width: 400, height: 300, spawn: { x: 0, y: 0 } }, 320, 550);
    decoder = { postMessage: capture };
  `, context);
  const map = elements.get("map");
  const event = { button: 0, pointerId: 1, pointerType: "mouse", clientX: 160, clientY: 275 };
  for (const [layer, type] of [["tile", 0], ["tile", 21], ["liquid", 21]]) {
    context.settings = { layer, id: 1, size: 1, amount: 255 };
    runInContext('setMode("picker")', context);
    map.events.get("pointerdown")(event);
    const request = posted.at(-1);
    assert.deepEqual([request.x, request.y], [0, 0]);
    context.inspected = { ...request, tile: { active: true, type, wall: 1, liquidType: 4, liquid: 97 } };
    runInContext("receiveInspection(inspected)", context);
    assert.equal(runInContext("mode", context), "brush");
  }
  assert.deepEqual(picked, [["tile", 0, undefined], ["tile", 21, undefined], ["liquid", 4, 97]]);
});

test("world objects use localized display labels", () => {
  const { context } = editorContext();
  for (const locale of ["en-US", "zh-CN", "zh-TW"]) {
    context.locale = locale;
    const fields = runInContext(`
      language = locale;
      strings = { ...copy[language], ...interactionCopy[language] };
      tileFields({
        active: true, type: 1, tileName: ["Stone", "A"], wall: 4, wallName: ["Wood", "B"], liquid: 0,
        entity: { name: "TEWeaponsRack", item: { nameEn: "Sword", nameZh: "C", quantity: 1 } }
      })
    `, context);
    for (const [name, value] of fields) assert.ok(name && value != null);
    assert.deepEqual(Array.from(fields, ([,value]) => value).filter((_, index) => index !== 2),
      locale === "en-US" ? ["Stone","Wood","TEWeaponsRack","Sword ×1"] : ["A","B","TEWeaponsRack","C ×1"]);
  }
});
