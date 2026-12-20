import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";

for (const project of ["api-probe/api-probe", "xnb-reader/reader"]) {
  test(`${project} targets net8 and permits newer runtimes`, () => {
    const xml = readFileSync(new URL(`../tools/${project}.csproj`, import.meta.url), "utf8");
    assert.match(xml, /<TargetFramework>net8\.0<\/TargetFramework>/);
    assert.match(xml, /<RollForward>Major<\/RollForward>/);
    assert.match(xml, /<UseAppHost>false<\/UseAppHost>/);
  });
}

test("setup and docs pin the same fork beyond the SDK 9-only build", () => {
  const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
  const pin = read(".pi/lib/modder-runtime.ts").match(/const commit = "([a-f0-9]{40})"/)?.[1];
  assert.ok(pin);
  assert.notEqual(pin, "dafc8a6c8f35ccd2025288880e6b763a1da41fa3");
  for (const path of ["docs/modder.md", "THIRD_PARTY_LICENSES.md"])
    assert.ok(read(path).includes("ruonanzh/terraria-modder/tree/" + pin), path);
});
