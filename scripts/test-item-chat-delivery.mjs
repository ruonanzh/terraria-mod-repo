import { test } from "node:test";
import assert from "node:assert/strict";
import generate from "../.pi/extensions/generate-2d-asset.ts";
import processArt from "../.pi/extensions/process-2d-asset.ts";
import validate from "../.pi/extensions/mod-lint.ts";

test("art tools and validation register no chat or delivery hooks", () => {
  const names = [];
  const pi = {
    registerTool(tool) {
      names.push(tool.name);
    },
    on(event) {
      assert.fail("Unexpected delivery hook: " + event);
    },
    sendMessage() {
      assert.fail("Unexpected automatic reply");
    },
  };
  for (const register of [generate, processArt, validate]) register(pi);
  assert.deepEqual(names, [
    "generate_2d_asset",
    "process_2d_asset",
    "validate_mod",
  ]);
});
