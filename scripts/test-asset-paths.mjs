import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { assetCacheStem, runAssetWorker } from "../.pi/lib/asset-worker.ts";
import { readArtReference } from "../.pi/lib/art-tool-files.ts";

test("extracted references stay inside the current workspace cache", (t) => {
  const root = mkdtempSync(join(tmpdir(), "asset-ref-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cache = join(root, ".preview", "terraria-assets-v1");
  const mod = join(root, "your_mods", "Test");
  mkdirSync(cache, { recursive: true });
  mkdirSync(mod, { recursive: true });
  const png = join(cache, "a".repeat(64) + ".png");
  writeFileSync(png, "fixture");
  assert.equal(readArtReference(root, mod, png).toString(), "fixture");
  assert.equal(readArtReference(root, mod, ".preview/terraria-assets-v1/" + "a".repeat(64) + ".png").toString(), "fixture");
  assert.throws(() => readArtReference(mod, mod, png));
  assert.throws(() => readArtReference(root, mod, join(cache, "preview.png")));
  for (const path of [
    ".preview/terraria-assets-v1/preview.png",
    ".preview/terraria-assets-v1/subdir/Inventory_Back_93d43559.png",
    ".preview/terraria-assets-v1/../terraria-assets-v1/Inventory_Back_93d43559.png",
    "your_mods/Other/Inventory_Back_93d43559.png",
  ]) assert.throws(() => readArtReference(root, mod, path), /INVALID_PATH/);
  for (const [key, names, expected] of [
    ["Images/Item_4032", ["RoastedDuck", "Roasted Duck"], "Item_4032_RoastedDuck"],
    ["Images/Projectile_1", ["WoodenArrowFriendly", "Wooden Arrow"], "Projectile_1_WoodenArrow"],
    ["Images/Tiles_2", undefined, "Tiles_2"],
    ["Images/Backgrounds/Underworld 0", undefined, "Underworld_0"],
    ["Images/Item_7", ["Internal", "{$ItemName.Other}"], "Item_7"],
  ]) {
    const stem = assetCacheStem(key, names, "1234abcd" + "0".repeat(56));
    assert.equal(stem, expected + "_1234abcd");
    const path = join(cache, stem + ".png");
    writeFileSync(path, "fixture");
    assert.equal(readArtReference(root, mod, path).toString(), "fixture");
    const relative = ".preview/terraria-assets-v1/" + stem + ".png";
    assert.equal(readArtReference(root, mod, relative).toString(), "fixture");
    assert.equal(readArtReference(root, mod, relative.replaceAll("/", "\\")).toString(), "fixture");
  }
});

for (const [name, assemblyPath, contentPath] of [
  ["flat Windows", "Terraria.exe", "Content"],
  ["macOS app bundle", "Terraria.app/Contents/Resources/Terraria.exe", "Terraria.app/Contents/Resources/Content"],
  ["macOS app bundle with MacOS executable", "Terraria.app/Contents/MacOS/Terraria.exe", "Terraria.app/Contents/Resources/Content"],
]) {
  test(`asset search finds vanilla images in the ${name} layout`, async (t) => {
    const cwd = mkdtempSync(join(tmpdir(), "terraria-asset-paths-"));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    function write(file, data) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, data);
    }
    const gameDir = join(cwd, "Terraria");
    const gameAssembly = join(gameDir, assemblyPath);
    const image = join(gameDir, contentPath, "Images", "Item_2.xnb");
    write(gameAssembly, "fixture");
    write(image, "fixture");
    write(join(cwd, ".gamer-agent.local.json"), JSON.stringify({ gameDir, gameAssembly }));
    for (const file of [
      "tools/find-game-asset-worker.ts",
      "tools/asset-image.ts",
      ".pi/lib/asset-search.ts",
      ".pi/lib/asset-worker.ts",
      ".pi/lib/game-paths.ts",
      ".pi/lib/runtime.ts",
      ".pi/lib/probe.ts",
      "vendor/csharp-game-inspector/lib/probe.ts",
      "vendor/csharp-game-inspector/lib/file-hash.ts",
      ".pi/lib/modder-runtime.ts",
      ".pi/lib/art-png.ts",
    ]) {
      const target = join(cwd, file);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(join(import.meta.dirname, "..", file), target);
    }
    write(join(cwd, ".pi/lib/asset-table.ts"), `
      export function reader() {}
      export function catalog() {
        return {
          aliases: { "Images/Item_2": ["Dirt Block"] },
          dimensions: new Map([["Images/Item_2", { width: 16, height: 16 }]]),
        };
      }
    `);

    const result = await runAssetWorker({
      cwd,
      params: { action: "search", source: "vanilla", query: "Dirt Block" },
    });
    assert.equal(result.status, "PASS", JSON.stringify(result));
    assert.equal(result.total, 1);
    assert.equal("page" in result, false);
    assert.deepEqual(result.items[0].names, ["Dirt Block"]);
    assert.equal(result.items[0].score, 100);
    assert.equal(result.items[0].key, "Images/Item_2");
    assert.equal(result.items[0].source, "vanilla");
    assert.equal("path" in result.items[0], false);
    assert.equal("id" in result.items[0], false);
    assert.deepEqual(result.items[0].size, { width: 16, height: 16 });
  });
}
