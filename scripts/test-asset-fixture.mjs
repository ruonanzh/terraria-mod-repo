import test from "node:test";
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  cpSync,
  readdirSync,
  renameSync,
  symlinkSync,
  unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readPaths, vanillaContentDir } from "../.pi/lib/game-paths.ts";
import { encodePng } from "../.pi/lib/art-png.ts";
test(
  "Terraria assets on build 27049944",
  { skip: process.env.TERRARIA_ASSET_LIVE !== "1" },
  async () => {
    const { default: register } =
      await import("../.pi/extensions/find-game-asset.ts");
    const cwd = mkdtempSync(join(tmpdir(), "asset-fixture-"));
    const gameDir = join(cwd, "game"),
      workshopDir = join(cwd, "105600");
    const paths = readPaths(process.cwd());
    assert(paths.gameDir && paths.gameAssembly);
    for (const dir of ["tools", ".pi/lib", "vendor/csharp-game-inspector/lib"])
      cpSync(resolve(dir), join(cwd, dir), {
        recursive: true,
        filter: (path) => !/[\\/](obj|bin)$/.test(path),
      });
    writeFileSync(
      join(cwd, ".gamer-agent.local.json"),
      JSON.stringify({
        gameDir,
        workshopDir,
        gameAssembly: join(gameDir, "Terraria.exe"),
        gameBuild: paths.gameBuild,
      }),
    );
    const images = "Content/Images";
    mkdirSync(join(gameDir, images), { recursive: true });
    cpSync(paths.gameAssembly, join(gameDir, "Terraria.exe"));
    const key = "Images/Inventory_Back";
    const data = readFileSync(
      join(vanillaContentDir(paths.gameDir, paths.gameAssembly), key + ".xnb"),
    );
    for (const [file, bytes] of Object.entries({
      Bad: data.subarray(0, -3),
      Header: Buffer.alloc(11),
      Inventory_Back: data,
    }))
      writeFileSync(join(gameDir, images, file + ".xnb"), bytes);
    for (const [id, ContentType] of [
      ["1", "ResourcePack"],
      ["2", "World"],
    ]) {
      const dir = join(workshopDir, id);
      mkdirSync(join(dir, images), { recursive: true });
      writeFileSync(
        join(dir, "workshop.json"),
        JSON.stringify({ ContentType }),
      );
      writeFileSync(
        join(dir, "pack.json"),
        JSON.stringify({ Version: { major: 1, minor: 0 } }),
      );
    }
    const file = join(workshopDir, "1", images, "Inventory_Back.png");
    const paint = (value) =>
      writeFileSync(
        file,
        encodePng({
          width: 1,
          height: 1,
          rgba: Buffer.from([value, 1, 1, 255]),
        }),
      );
    paint(100);
    cpSync(file, join(workshopDir, "2", images, "Inventory_Back.png"));
    function digest() {
      const hash = createHash("sha256");
      for (const root of [gameDir, workshopDir])
        for (const entry of readdirSync(root, {
          recursive: true,
          withFileTypes: true,
        }))
          if (entry.isFile())
            hash
              .update(entry.name)
              .update(readFileSync(join(entry.parentPath, entry.name)));
      return hash.digest("hex");
    }
    let tool;
    register({
      registerTool(t) {
        tool = t;
      },
    });
    const call = async (p) =>
      (await tool.execute("", p, undefined, undefined, { cwd })).details;
    if (
      process.platform === "win32" &&
      process.env.ProgramFiles &&
      existsSync(join(process.env.ProgramFiles, "dotnet", "dotnet.exe"))
    ) {
      // Exercise the installed SDK fallback for both catalog and extraction.
      const path = process.env.PATH;
      const isolatedKey = "Images/Probe_" + randomUUID();
      writeFileSync(
        join(gameDir, images, basename(isolatedKey) + ".xnb"),
        data,
      );
      try {
        process.env.PATH = process.env.SystemRoot + "\\System32";
        const result = await call({
          action: "extract",
          source: "vanilla",
          key: isolatedKey,
        });
        assert(result.item.png, JSON.stringify(result));
      } finally {
        process.env.PATH = path;
      }
    }
    const initial = digest();
    const defaults = await call({ action: "search", query: key });
    assert.deepEqual(
      defaults.items.map((r) => r.source),
      ["vanilla"],
    );
    assert.equal(
      (await call({ action: "search", source: "1", query: key })).total,
      1,
    );
    assert.equal(
      (await call({ action: "search", source: "2", query: key })).total,
      0,
    );
    const batch = await call({
      action: "batch",
      source: "vanilla",
      keys: ["Images/Bad", "Images/Missing", "Images/Header", key],
    });
    console.log(batch);
    assert.deepEqual([batch.success, batch.failed, batch.missing], [1, 2, 1]);
    assert.equal(
      JSON.parse(readFileSync(batch.manifest)).items.at(-1).key,
      key,
    );
    const extract = async (source) =>
      (await call({ action: "extract", source, key })).item;
    const vanilla = await extract("vanilla"),
      first = await extract("1");
    assert((await extract("1")).cacheHit);
    for (const action of ["info", "extract"]) {
      const single = await call({ action, key });
      assert.equal(single.status, "PASS");
      assert.equal(single.item.png, vanilla.png);
      assert.equal(single.item.path, vanilla.path);
      const missing = await call({ action, key: "Images/Missing" });
      assert.equal(missing.status, "FAIL");
      assert.equal(missing.item.missing, "Images/Missing");
      assert(missing.next);
      for (const field of ["items", "success", "missing", "failed"]) {
        assert(!(field in single));
        assert(!(field in missing));
      }
    }
    const broken = await call({
      action: "extract",
      source: "vanilla",
      key: "Images/Bad",
    });
    assert.equal(broken.status, "FAIL");
    assert(broken.item.error && broken.next);
    assert.equal(digest(), initial);
    paint(200);
    const updated = digest();
    assert.notEqual((await extract("1")).png, first.png);
    assert.equal((await extract("vanilla")).png, vanilla.png);
    const preview = () => call({ action: "preview", keys: [key] });
    const root = join(cwd, ".preview");
    const cache = join(root, "terraria-assets-v1");
    assert.equal(batch.manifest, join(cache, basename(batch.manifest)));
    assert.equal(vanilla.png, join(cache, basename(vanilla.png)));
    assert.equal(first.png, join(cache, basename(first.png)));
    assert.match(basename(vanilla.png), /^Inventory_Back_[a-f0-9]{8}\.png$/);
    assert.notEqual(vanilla.png, first.png);
    const outside = mkdtempSync(join(tmpdir(), "outside-preview-"));
    for (const link of [root, cache]) {
      renameSync(link, link + ".saved");
      symlinkSync(
        outside,
        link,
        process.platform === "win32" ? "junction" : "dir",
      );
      try {
        await assert.rejects(preview(), /LINK:/);
        await assert.rejects(extract("vanilla"), /LINK:/);
        assert.deepEqual(readdirSync(outside), []);
      } finally {
        unlinkSync(link);
        renameSync(link + ".saved", link);
      }
    }
    const files = readdirSync(cache);
    const { preview: sheet } = await preview();
    assert.equal(sheet, join(cache, basename(sheet)));
    assert.equal((await preview()).preview, sheet);
    assert.deepEqual(
      readdirSync(cache).sort(),
      [...files, basename(sheet)].sort(),
    );
    assert(!existsSync(join(cwd, "your_mods")));
    assert.equal(digest(), updated);
    console.log({ initial, updated, cwd });
  },
);
