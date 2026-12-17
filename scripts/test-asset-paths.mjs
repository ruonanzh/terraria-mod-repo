import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { runAssetWorker } from "../.pi/lib/asset-worker.ts";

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
      ".pi/lib/game-paths.ts",
      ".pi/lib/runtime.ts",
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
    assert.equal(result.items[0].path, image);
    assert.deepEqual(result.items[0].size, { width: 16, height: 16 });
  });
}
