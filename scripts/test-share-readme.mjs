import test from "node:test";
import assert from "node:assert/strict";
import { shareReadme } from "../.pi/lib/share-readme.ts";

test("recipient can install, isolate saves and remove one code mod", () => {
  const text = shareReadme({
    name: "example-id",
    version: "2.3.4",
    build: "123456",
    commit: "f".repeat(40),
  });
  for (const part of [
    "example-id 2.3.4",
    "Steam build 123456",
    "f".repeat(40),
    "Apple Silicon",
    "trusted",
    "personal saves",
    ".NET SDK 8 or later",
    ".NET 10 LTS",
    "Loaded:",
    "name from manifest.json and v2.3.4",
    "enabled-mods.client.json",
    'echo "$LAB"',
    "replaces all of build/mac",
    "bash build-mac.sh --app",
    "build/mac/TerrariaModder/mods/example-id/manifest.json",
    'bash run-mac.sh --app "$APP" --data "$LAB"',
    "Disable",
    "Uninstall",
  ])
    assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /\.gamer-agent-pi|\/Users\/|--mod\b/);
});
