import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// Keep the real output helpers and replace only assembly lookup and the probe.
const real = new URL("../.pi/lib/decompile.ts", import.meta.url).href;
const stub = `
  export * from ${JSON.stringify(real)};
  export const inspectionInput = () => ({ file: "Fixture.exe" });
  export function inspect(cwd, file, build, q) {
    if (q.member === "fail") throw Error(q.target);
    if (q.member === "invalid") throw Error("INVALID_ARGUMENT: " + q.target);
    return q.target;
  }
`;
const hooks = registerHooks({
  resolve(id, ctx, next) {
    if (id !== "../lib/decompile.ts") return next(id, ctx);
    return {
      shortCircuit: true,
      url: "data:text/javascript," + encodeURIComponent(stub),
    };
  },
});

const tools = [];
try {
  for (const kind of ["api", "code"]) {
    const register = (await import(`../.pi/extensions/inspect-game-${kind}.ts`))
      .default;
    register({ registerTool: (tool) => tools.push(tool) });
  }
} finally {
  hooks.deregister();
}

function check(text) {
  const bytes = Buffer.byteLength(text);
  assert.ok(bytes <= 48000, `${bytes} UTF-8 bytes including notice`);
  assert.ok(!text.includes("\uFFFD"));
  assert.ok(text.endsWith("... (output truncated at 48000 bytes)"));
}

for (const tool of tools) {
  const run = (target, member) =>
    tool.execute(
      "bytes",
      { source: "vanilla", action: "search", target, member },
      undefined,
      undefined,
      { cwd: process.cwd() },
    );
  const exact = "\u732B".repeat(15998);
  const large = "a" + "\u{1F43E}".repeat(13000);

  test(`${tool.name} preserves exactly 48000 UTF-8 bytes`, async () => {
    assert.ok((await run(exact)).content[0].text === "PASS: " + exact);
  });
  test(`${tool.name} counts the truncation notice`, async () => {
    const text = (await run(large)).content[0].text;
    assert.ok(text.startsWith("PASS: a\u{1F43E}"));
    check(text);
  });
  test(`${tool.name} bounds unknown parameter names before lookup`, async () => {
    await assert.rejects(
      tool.execute("bytes", { [large]: true }, undefined, undefined, {
        cwd: process.cwd(),
      }),
      (error) => {
        assert.ok(
          error.message.startsWith("INVALID_ARGUMENT: Unknown parameter"),
        );
        check(error.message);
        return true;
      },
    );
  });
  if (tool.name === "inspect_game_api") {
    test("API preserves the prefix of a long validation error", async () => {
      await assert.rejects(run(large, "invalid"), (error) => {
        assert.ok(error.message.startsWith("INVALID_ARGUMENT:"));
        check(error.message);
        return true;
      });
    });
  }
  test(`${tool.name} counts the error prefix and truncation notice`, async () => {
    await assert.rejects(run(large, "fail"), (error) => {
      assert.ok(error.message.startsWith("CODE_QUERY:"));
      check(error.message);
      return true;
    });
  });
}
