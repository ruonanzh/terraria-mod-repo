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

test("prefer a complete .NET 8 toolchain over a newer incomplete candidate", async () => {
  const { probeDotnet } = await import("../.pi/lib/runtime.ts");
  const result = await probeDotnet(
    ["new", "complete", "old"],
    async (bin, arg) => {
      if (arg === "--list-runtimes")
        return (
          "Microsoft.NETCore.App " + (bin === "new" ? 9 : 8) + ".0.1 [root]"
        );
      return (bin === "old" ? 8 : 9) + ".0.100 [root]";
    },
  );
  assert.equal(result.path, "complete");
  assert.deepEqual(result.rt, [8]);
  assert.deepEqual(result.sdk, [9]);
});

// AOTA runtime readiness contract, adapted for instruction-only setup.
test("only missing prerequisites produce installation instructions", () => {
  const checked = assess("tml", true, false, [8], [9]);
  assert.match(checked.text, /^FAIL:/);
  assert.match(checked.text, /NEXT:.*install_runtime/);
  const loader = assess("tml", true, false, [8], [9], true);
  assert.match(loader.text, /"missing":\["tModLoader"\]/);
  assert.match(loader.text, /NEXT:.*1281930/);
  assert.doesNotMatch(loader.text, /dotnet.microsoft.com/);
  const sdk = assess("tml", true, true, [8], [7], true);
  assert.match(sdk.text, /SDK 8 or later/);
  assert.doesNotMatch(sdk.text, /1281930/);
  const runtime = assess("code", true, false, [9], [9], true);
  assert.match(runtime.text, /\.NET 8 runtime/);
  assert.doesNotMatch(runtime.text, /1281930/);
  assert.doesNotMatch(assess("pack", true, false, [], [], true).text, /NEXT:/);
});

for (const target of ["pack", "tml", "code"]) {
  test("setup guidance retains target=" + target, () => {
    const { text } = assess(target, false, false, [], [], true);
    assert.match(text, /^FAIL:.*\nNEXT:/);
    assert.ok(text.includes("check_runtime with target=" + target + " after setup"));
    assert.match(text, /This tool did not install software/);
    if (target === "tml") assert.match(text, /1281930.*set_game_dir with tmlDir/);
  });
}
