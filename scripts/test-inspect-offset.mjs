import assert from "node:assert/strict";
import { resolve } from "node:path";
import test from "node:test";
import { inspect } from "../.pi/lib/decompile.ts";

const file = resolve("tools/api-probe/lib/System.Collections.Immutable.dll");
const target = "System.Collections.Immutable.ImmutableArray";
async function lines(action, options) {
  const result = await inspect(
    process.cwd(),
    file,
    "fixture",
    { source: "vanilla", action, target, ...options },
    false,
  );
  return result.split(/\r?\n/);
}

test("API defaults to limit 200 within the output budget", async () => {
  const page = await lines("strings", { target: "" });
  assert.equal(page.at(-1), "Next page: offset=200.");
  assert.deepEqual(page, await lines("strings", { target: "", limit: 200 }));
});

for (const action of ["members", "decompile", "il"]) {
  test(action + " pages body lines and repeats both headers", async () => {
    const first = await lines(action, { limit: 2 });
    assert.equal(first.at(-1), "Next page: offset=2.");
    const next = await lines(action, { limit: 2, offset: 2 });
    assert.equal(next.at(-1), "Next page: offset=4.");
    assert.deepEqual(next.slice(0, 2), first.slice(0, 2));
    const combined = await lines(action, { limit: 4 });
    assert.deepEqual(combined, [...first.slice(0, -1), ...next.slice(2)]);
    assert.equal(combined.length, 7);
  });
}
