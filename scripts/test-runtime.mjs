import test from "node:test";
import assert from "node:assert/strict";
import { assess } from "../.pi/lib/runtime.ts";
test("direct builds require matching .NET runtime, vanilla has no tML dependency", () => {
  assert.equal(assess("pack", true, false, [], []).ok, true);
  assert.equal(assess("tml", true, true, [9], [9]).ok, false);
  assert.equal(assess("tml", true, true, [8], [9]).ok, true);
  assert.equal(assess("tml", true, true, [8], []).ok, false);
  assert.equal(assess("tml", true, false, [8], [8]).ok, false);
  assert.equal(assess("code", true, false, [8], []).ok, false);
});
