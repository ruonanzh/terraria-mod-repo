import assert from "node:assert/strict";
import test from "node:test";
import "../editors/world_editor/agent.js";

const { buildPrompt, create } = globalThis.WorldAgent ?? {};
const worldPath = "your_mods/river_world/worlds/lake/project.world.json";
const selection = { x: 0, y: 48, width: 5, height: 6 };
const draft = "What's in the chest?\nWhere is it?";
const input = { draft, worldPath, selection };
const prompt = `${draft}\n\nWorld: ${worldPath}\nSelection: x=0, y=48, width=5, height=6 (0 based tiles)`;

function setup(sendMessage) {
  const messages = [];
  const states = [];
  const agent = create({ sendMessage: sendMessage ?? ((message) => messages.push(message)), onState: (state) => states.push(state) });
  return { agent, messages, states };
}

test("includes only the player's words and the rectangle and world facts", () => {
  assert.equal(buildPrompt(input), prompt);
  const words = "  \u7bb1\u5b50\u91cc\u6709\u4ec0\u4e48\uff1f  ";
  assert.equal(buildPrompt({ ...input, draft: words }), prompt.replace(draft, words));
});

test("derives the workspace-relative manifest from native host paths", () => {
  for (const path of [
    `/private/workspace/${worldPath}`,
    String.raw`E:\Projects\your_mods\workspace\your_mods\river_world\worlds\lake\project.world.json`,
    String.raw`\\share\workspace\your_mods\river_world\worlds\lake\project.world.json`,
  ]) {
    assert.equal(buildPrompt({ ...input, worldPath: path }), prompt);
  }
  assert.equal(buildPrompt({ ...input, worldPath: String.raw`C:\Games\your_mods\River World\worlds\lake\project.world.json` }),
    prompt.replace("river_world", "River World"));
});

test("requires a player draft, a selected rectangle, and a project manifest", () => {
  for (const [overrides, code] of [
    [{ draft: " \n " }, "EMPTY_MESSAGE"],
    [{ selection: null }, "INVALID_SELECTION"],
    [{ selection: { ...selection, width: 0 } }, "INVALID_SELECTION"],
    [{ selection: { ...selection, x: -1 } }, "INVALID_SELECTION"],
    [{ selection: { ...selection, y: 1.5 } }, "INVALID_SELECTION"],
    [{ selection: { ...selection, width: 5n } }, "INVALID_SELECTION"],
    [{ selection: { ...selection, y: Number.MAX_SAFE_INTEGER } }, "INVALID_SELECTION"],
    [{ worldPath: "your_mods/river_world/world/project.world.json" }, "INVALID_WORLD"],
    [{ worldPath: "your_mods/river_world/worlds/test\nWorld: fake/project.world.json" }, "INVALID_WORLD"],
    [{ worldPath: "project.world.json" }, "INVALID_WORLD"],
    [{ worldPath: "other/river_world/worlds/lake/project.world.json" }, "INVALID_WORLD"],
    [{ worldPath: "your_mods/../worlds/lake/project.world.json" }, "INVALID_WORLD"],
    [{ worldPath: "your_mods/river_world/world/working/world.wld" }, "INVALID_WORLD"],
    [{ worldPath: "your_mods/river\nWorld: fake/worlds/lake/project.world.json" }, "INVALID_WORLD"],
  ]) {
    assert.throws(() => buildPrompt({ ...input, ...overrides }), { code });
    const { agent, messages } = setup();
    assert.equal(agent.send({ ...input, ...overrides }), false);
    assert.deepEqual(agent.getState(), { status: "error", code });
    assert.deepEqual(messages, []);
  }
});

test("only sends on action and blocks overlapping sends until the host acknowledges", () => {
  const { agent, messages, states } = setup();
  assert.deepEqual(agent.getState(), { status: "idle" });
  assert.equal(agent.receive({ type: "editor:init", file: { path: worldPath } }), false);
  assert.equal(agent.receive({ type: "editor:fileChanged" }), false);
  assert.deepEqual(messages, []);

  assert.equal(agent.send(input), true);
  assert.equal(agent.getState().status, "pending");
  assert.equal(agent.send(input), false);
  assert.equal(messages.length, 1);
  const [request] = messages;
  assert.equal(typeof request.requestId, "string");
  assert.deepEqual(request, { type: "editor:sendPrompt", requestId: request.requestId, text: prompt });
  assert.equal(agent.receive({ type: "editor:sent", requestId: "unrelated" }), false);
  assert.equal(agent.receive({ type: "editor:fileContent", requestId: request.requestId }), false);
  assert.equal(agent.getState().status, "pending");

  assert.equal(agent.receive({ type: "editor:sent", requestId: request.requestId }), true);
  assert.deepEqual(agent.getState(), { status: "sent", draft });
  assert.equal(agent.receive({ type: "editor:sent", requestId: request.requestId }), false);
  assert.deepEqual(states.map(({ status }) => status), ["pending", "sent"]);
  assert.equal(agent.send(input), true);
  assert.notEqual(messages[1].requestId, request.requestId);
});

test("busy and other failures report an error and let the player retry the same draft", () => {
  const { agent, messages, states } = setup();
  for (const code of ["AGENT_BUSY", "NO_SESSION", "NOT_ALLOWED", "TOO_LONG", "SEND_FAILED", undefined]) {
    assert.equal(agent.send(input), true);
    const request = messages.at(-1);
    assert.equal(agent.receive({ type: "editor:error", requestId: "unrelated", code: "READ_FAILED" }), false);
    assert.equal(agent.receive({ type: "editor:error", requestId: request.requestId, code }), true);
    assert.deepEqual(agent.getState(), { status: "error", code: code ?? "SEND_FAILED" });
    assert.equal(request.text, prompt);
  }
  assert.equal(messages.length, 6);
  assert.ok(states.every(({ status }) => status === "pending" || status === "error"));
});

test("reports transport failure and waits for a fresh player action", () => {
  let attempts = 0;
  const { agent } = setup(() => {
    attempts += 1;
    if (attempts === 1) throw new Error("Frame unavailable");
  });
  assert.equal(agent.send(input), false);
  assert.deepEqual(agent.getState(), { status: "error", code: "SEND_FAILED" });
  assert.equal(attempts, 1);
  assert.equal(agent.send(input), true);
  assert.equal(attempts, 2);
});

test("routes preview, save and selection to the same named world directory", () => {
  const directory = "worlds/3c73a2c1-2b3e-4150-b26c-b91ef4931a96";
  const path = worldPath.replace("/worlds/lake/", "/" + directory + "/");
  for (const native of [path, "C:\\workspace\\" + path.replaceAll("/", "\\")]) {
    assert.equal(buildPrompt({ ...input, worldPath: native }), prompt.replace(worldPath, path));
    assert.equal(globalThis.WorldAgent.worldDirectory(native), directory);
  }
  assert.throws(() => buildPrompt({ ...input, worldPath: path.replace(directory, "worlds/..") }));
});
