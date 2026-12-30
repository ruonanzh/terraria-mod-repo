import assert from "node:assert/strict";
import test from "node:test";
import "../editors/world_editor/save.js";

const operation = { layer: "tile", id: 1, x: 4, y: 5, width: 2, height: 3 };
const manifest = (revision, lastEditorChangeId) => ({
  revision, encoding: "utf8", data: JSON.stringify({ version: 1, lastEditorChangeId }),
});

function fixture(onMessage, onSaved = () => {}, directory = "worlds/lake") {
  let disk = manifest("first");
  const messages = [];
  const states = [];
  const controller = globalThis.WorldSave.create({
    sendMessage(message) {
      messages.push(message);
      onMessage?.(message, controller, (file) => { disk = file; });
    },
    worldDirectory: () => directory,
    readManifest: async () => disk,
    onState: (state) => states.push(state.status),
    onSaved,
    pollInterval: 5,
  });
  controller.load(disk);
  return { controller, messages, states, replace: (file) => { disk = file; } };
}

test("saves a snapshot under the project, applies it, and verifies its manifest receipt", async () => {
  const saved = [];
  const { controller, messages, states } = fixture((request, controller, replace) => {
    const { requestId } = request;
    if (request.type === "editor:save") {
      assert.equal(controller.receive({ type: "editor:saved", requestId: "other" }), false);
      controller.receive({ type: "editor:saved", requestId });
    } else {
      replace(manifest("second", request.changeId));
      void controller.check();
      controller.receive({ type: "editor:applied", requestId });
    }
  }, (file) => saved.push(file.revision), "worlds/3c73a2c1-2b3e-4150-b26c-b91ef4931a96");

  const saving = controller.save([operation]);
  assert.equal(await controller.save([operation]), false);
  assert.equal(await saving, true);
  const [{ path, data }, { changeId }] = messages;
  assert.equal(path, `worlds/3c73a2c1-2b3e-4150-b26c-b91ef4931a96/changes-${changeId}.json`);
  assert.deepEqual(JSON.parse(data), { version: 1, changeId, baseRevision: "first", operations: [operation] });
  assert.deepEqual(saved, ["second"]);
  assert.deepEqual(states, ["idle", "saving", "idle"]);
  assert.equal(await controller.guard(), true);
});

test("external changes latch stale even if the revision returns to its previous value", async () => {
  const { controller, replace, messages } = fixture();
  replace(manifest("external"));
  assert.equal(await controller.check(), false);
  replace(manifest("first"));
  assert.equal(await controller.guard(), false);
  assert.equal(await controller.save([operation]), false);
  assert.equal(controller.getState().status, "stale");
  assert.deepEqual(messages, []);
  controller.load(manifest("first"));
  assert.equal(await controller.guard(), true);
});

test("apply acknowledgment without the matching receipt does not clear the draft", async () => {
  let reloads = 0;
  const { controller } = fixture((request, controller, replace) => {
    if (request.type === "editor:apply") replace(manifest("external", "another-change"));
    controller.receive({
      type: request.type === "editor:save" ? "editor:saved" : "editor:applied",
      requestId: request.requestId,
    });
  }, () => { reloads++; });
  assert.equal(await controller.save([operation]), false);
  assert.equal(controller.getState().status, "stale");
  assert.equal(reloads, 0);
});

test("polling detects an external change without a host notification", async () => {
  const { controller, replace } = fixture();
  controller.start();
  try {
    replace(manifest("external"));
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(controller.getState().status, "stale");
  } finally {
    controller.stop();
  }
});

test("a save preflight catches a newer world before posting any writes", async () => {
  const { controller, replace, messages } = fixture();
  replace(manifest("external"));
  assert.equal(await controller.save([operation]), false);
  assert.deepEqual(messages, []);
  assert.equal(controller.getState().status, "stale");
});

test("a late external change during the saved map reload still requires explicit reload", async () => {
  const { controller, replace } = fixture((request, controller, replace) => {
    if (request.type === "editor:apply") replace(manifest("second", request.changeId));
    controller.receive({
      type: request.type === "editor:save" ? "editor:saved" : "editor:applied",
      requestId: request.requestId,
    });
  }, (file) => {
    assert.equal(controller.load(file), true);
    replace(manifest("external"));
  });
  assert.equal(await controller.save([operation]), false);
  assert.deepEqual(controller.getState(), { status: "stale", code: "WORLD_CHANGED" });
});

test("an apply failure leaves the current world open and allows retrying", async () => {
  let reloads = 0;
  const { controller, messages } = fixture((request, controller) => {
    controller.receive({
      type: request.type === "editor:save" ? "editor:saved" : "editor:error",
      requestId: request.requestId,
      code: "WORLD_EDIT_FAILED",
    });
  }, () => { reloads++; });
  assert.equal(await controller.save([operation]), false);
  assert.deepEqual(controller.getState(), { status: "error", code: "WORLD_EDIT_FAILED" });
  assert.equal(await controller.guard(), true);
  assert.equal(await controller.save([operation]), false);
  assert.equal(messages.length, 4);
  assert.equal(reloads, 0);
});
