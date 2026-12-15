import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";
import { decodePng } from "../.pi/lib/art-png.ts";
import { readPaths } from "../.pi/lib/game-paths.ts";
import { catalog } from "../.pi/lib/asset-table.ts";
test(
  "Windows assets on build 27049944",
  { skip: process.env.TERRARIA_ASSET_LIVE !== "1" },
  async () => {
    const { default: register } =
      await import("../.pi/extensions/find-game-asset.ts");
    const cwd = process.cwd();
    let tool;
    register({
      registerTool(t) {
        assert(!tool);
        tool = t;
      },
    });
    const hash = (file) =>
      createHash("sha256").update(fs.readFileSync(file)).digest("hex");
    async function call(action, params) {
      const { details, content } = await tool.execute(
        "asset",
        { action, ...params },
        undefined,
        undefined,
        { cwd },
      );
      console.log(JSON.stringify({ action, params, details }));
      if (action === "preview") {
        assert.equal(content[1].type, "image");
        const match = content[0].text.match(
          /!\[Texture comparison\]\((\.preview\/terraria-assets-v1\/[^/\\\s()]+\.png)\)/,
        );
        assert(match, "Provide the preview as a ready-to-use chat image");
        assert(
          content[0].text.includes(
            `\n\n[Open texture comparison](${match[1]})`,
          ),
          "Provide a separate file link when the inline image is unavailable",
        );
        assert.equal(details.preview, join(cwd, decodeURIComponent(match[1])));
        assert.equal(
          dirname(details.preview),
          join(cwd, ".preview", "terraria-assets-v1"),
        );
        assert.equal(
          fs.readFileSync(details.preview).toString("base64"),
          content[1].data,
        );
      }
      return details;
    }
    const { aliases, dimensions } = await catalog(
      cwd,
      readPaths(cwd).gameAssembly,
    );
    assert.equal(dimensions.size, 15145);
    const search = async (query) =>
      (await call("search", { query, pageSize: 4 })).items;

    const localized = aliases["Images/Item_2"].find((name) =>
      /\p{Script=Han}/u.test(name),
    );
    assert(localized, "Dirt Block must have a Chinese alias in this build");
    for (const q of [localized, "Dirt Block", "2"])
      assert((await search(q)).some((r) => r.key === "Images/Item_2"));
    assert((await search("Images/Acc_neck_6"))[0].caseMismatch);
    assert.equal((await search("Images/Item_1543 (1)")).length, 0);
    const key = "Images/Inventory_Back";
    const rows = (await search(key)).filter((r) => r.key === key);
    assert.deepEqual(rows.map((r) => r.source).sort(), [
      "2448259079",
      "vanilla",
    ]);
    const originals = rows.map((r) => hash(r.path));
    const ids = rows.map((r) => r.id);
    const preview = await call("preview", { ids });
    assert.deepEqual(
      preview.items.map((r) => r.id),
      ids,
    );
    assert(preview.scales.every((s) => s > 1));
    for (const r of rows) {
      const item = (await call("info", { id: r.id })).items[0];
      assert.equal(item.path, r.path);
      const out = (await call("extract", { id: r.id })).items[0];
      assert.equal(dirname(out.png), join(tmpdir(), "terraria-assets-v1"));
      assert(out.cacheHit);
      assert.equal(out.sha256, hash(out.png));
      assert.deepEqual(out.size, { width: 52, height: 52 });
      if (r.source !== "vanilla") assert.equal(hash(r.path), hash(out.png));
    }
    assert.deepEqual(
      rows.map((r) => hash(r.path)),
      originals,
    );
    const extract = async (key) =>
      (await call("extract", { source: "vanilla", key })).items[0];
    const glow = await extract("Images/Glow_1");
    assert.deepEqual(
      [...decodePng(fs.readFileSync(glow.png)).rgba.subarray(104, 108)],
      [26, 42, 131, 127],
    );
    assert.equal((await extract("Images/Extra_157")).lost, 3464);
  },
);
