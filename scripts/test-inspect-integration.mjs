import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import registerApi from "../.pi/extensions/inspect-game-api.ts";
import registerCode from "../.pi/extensions/inspect-game-code.ts";

let api, code;
registerApi({ registerTool: (t) => (api = t) });
registerCode({ registerTool: (t) => (code = t) });

test("Terraria registers structured inspectors, default vanilla and shared relationship actions", () => {
  for (const t of [api, code]) {
    assert.deepEqual(t.outputSchema?.required, ["status", "action"]);
    const fields = t.parameters.properties ?? t.parameters;
    if (t.parameters.required)
      assert(!t.parameters.required.includes("source"));
    else assert.equal(fields.source.kind, "Optional");
    assert(!fields.dll);
  }
  const choices = (api.parameters.properties ?? api.parameters).action;
  const actions =
    choices.anyOf?.map((x) => x.const) ??
    Object.values(choices)
      .filter((v) => v.kind === "Literal")
      .map((v) => Object.values(v).slice(0, -1).join(""));
  for (const action of ["callees", "derived"])
    assert.ok(actions.includes(action));
  assert.ok((code.parameters.properties ?? code.parameters).force);
});

test("source resolution keeps missing Core independent from vanilla", async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), "terraria-queries-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  for (const tool of [api, code]) {
    const run = (source) =>
      tool.execute(
        "test",
        { action: "search", target: "Example", source },
        undefined,
        undefined,
        { cwd },
      );
    let missing = await run("modder");
    assert.equal(missing.structuredContent.status, "FAIL");
    assert.match(missing.content[0].text, /target=modder/);
    assert.equal((await run()).structuredContent.status, "FAIL");
  }
});

for (const t of [api, code]) {
  test(
    t.name + " bounds long validation errors without breaking UTF-8",
    async () => {
      await assert.rejects(
        t.execute(
          "bytes",
          { ["\u{1F43E}".repeat(13000)]: true },
          undefined,
          undefined,
          { cwd: process.cwd() },
        ),
        (error) => {
          assert.match(error.message, /^INVALID_ARGUMENT: Unknown parameter/);
          assert.ok(Buffer.byteLength(error.message) <= 49152);
          assert(!error.message.includes("\ufffd"));
          return true;
        },
      );
    },
  );
}
