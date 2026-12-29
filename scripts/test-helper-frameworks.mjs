import { existsSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { invalidProbeFile } from "../vendor/csharp-game-inspector/lib/probe.ts";

test("code inspection ships a verified probe without a local SDK project", () => {
  const cwd = fileURLToPath(new URL("../", import.meta.url));
  assert.equal(invalidProbeFile(cwd), undefined);
  assert.equal(
    existsSync(new URL("../tools/api-probe/api-probe.csproj", import.meta.url)),
    false,
  );
});

test("xnb-reader targets net8 and permits newer runtimes", () => {
  const xml = readFileSync(
    new URL("../tools/xnb-reader/reader.csproj", import.meta.url),
    "utf8",
  );
  assert.match(xml, /<TargetFramework>net8\.0<\/TargetFramework>/);
  assert.match(xml, /<RollForward>Major<\/RollForward>/);
  assert.match(xml, /<UseAppHost>false<\/UseAppHost>/);
});

test("setup and docs pin the same fork beyond the SDK 9-only build", () => {
  const read = (path) =>
    readFileSync(new URL("../" + path, import.meta.url), "utf8");
  const pin = read(".pi/lib/modder-runtime.ts").match(
    /const commit = "([a-f0-9]{40})"/,
  )?.[1];
  assert.ok(pin);
  assert.notEqual(pin, "dafc8a6c8f35ccd2025288880e6b763a1da41fa3");
  assert.notEqual(
    pin,
    "7f91c555cf37797eb9e334edecd51a9ca5e22914",
    "Missing macOS/create-player-app.sh",
  );
  for (const path of ["docs/modder.md", "THIRD_PARTY_LICENSES.md"])
    assert.ok(
      read(path).includes("ruonanzh/terraria-modder/tree/" + pin),
      path,
    );
});
