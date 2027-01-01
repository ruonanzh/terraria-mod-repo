import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import register from "../.pi/extensions/preview-2d-asset.ts";
import { encodePng, decodePng } from "../.pi/lib/art-png.ts";
import { readPaths, savePaths } from "../.pi/lib/game-paths.ts";
import { assetCacheDir } from "../.pi/lib/asset-worker.ts";

let tool;
register({
  registerTool(t) {
    tool = t;
  },
});
const image = (width, height) =>
  encodePng({ width, height, rgba: Buffer.alloc(width * height * 4, 255) });
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "scene preview "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const mod = "your_mods/Trial",
    modPath = join(cwd, mod);
  mkdirSync(join(modPath, ".preview"), { recursive: true });
  const ctx = {
    cwd,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath } },
      ],
    },
  };
  const source = mod + "/.preview/sample #1.png";
  const run = (params) =>
    tool.execute("test", { source, ...params }, undefined, undefined, ctx);
  return { cwd, modPath, source, run };
}

test("unbound artwork shows the extracted PNG inline without publishing files", async (t) => {
  const { cwd, modPath } = fixture(t);
  const source = join(assetCacheDir(cwd), "Fox_f00df00d.png");
  mkdirSync(assetCacheDir(cwd), { recursive: true });
  writeFileSync(source, image(24, 72));
  const ctx = { cwd, sessionManager: { getEntries: () => [] } };
  const run = (args) => tool.execute("preview", { source, ...args }, undefined, undefined, ctx);
  for (const type of ["item", "food", "animated_item", "animation"]) {
    const r = await run({ type, frames: type.includes("animat") ? 3 : undefined });
    assert.match(r.content[0].text, new RegExp("^PASS\\nOffline " + type.replace("_", " ")));
    assert.deepEqual(r.content.map(c => c.type), ["text", "image"]);
    assert.equal(r.details.card, undefined);
    assert.equal(r.details.preview, undefined);
  }
  assert.deepEqual(readdirSync(assetCacheDir(cwd)), ["Fox_f00df00d.png"]);
  assert.deepEqual(readdirSync(join(modPath, ".preview")), []);
  assert.equal((await run({ type: "image", out: "your_mods/Trial/test.png" })).details.ok, false);
  assert.equal(existsSync(join(modPath, "test.png")), false);
});

test("a published card invites feedback before its links", async (t) => {
  const { cwd, source, run } = fixture(t);
  writeFileSync(join(cwd, source), image(24, 72));
  const card = await run({ type: "animation", frames: 3 });
  assert.match(card.content.at(-1).text, /Share the Art Card.*comments\..*\[Art Card\]/s);
  assert.doesNotMatch((await run({ type: "image" })).content[0].text, /Art Card/);
});

test("a draft without a vanilla key keeps a readable PNG, without claiming a card", async (t) => {
  const { cwd, source, run } = fixture(t);
  writeFileSync(join(cwd, source), image(32, 32));
  const basic = await run({ type: "image" });
  for (const type of [
    "wearable",
    "mount",
    "furniture",
    "wall",
    "grass",
    "block",
  ]) {
    const r = await run({ type });
    assert.deepEqual(
      r.content.map((x) => x.type),
      ["text", "image"],
    );
    assert.match(r.content[0].text, /^PARTIAL\n.*key.*\nNEXT: .*key/);
    assert.equal(r.content[1].data, basic.content[1].data);
    assert.equal(r.details.card, undefined);
  }
});

test("scene previews cannot write to another project or use image-only out", async (t) => {
  const { cwd, run } = fixture(t);
  mkdirSync(join(cwd, "your_mods/Other"));
  writeFileSync(join(cwd, "your_mods/Other/x.png"), image(16, 16));
  await assert.rejects(
    run({ type: "mount", source: "your_mods/Other/x.png" }),
    /INVALID_PATH|WRONG_MOD/,
  );
  await assert.rejects(
    run({ type: "mount", out: "your_mods/Trial/x.png" }),
    /INVALID_ACTION/,
  );
});

test(
  "a replacement returns a separate PNG with a versioned card, including when used again",
  { skip: process.env.TERRARIA_ASSET_LIVE !== "1" },
  async (t) => {
    const { cwd, source, run } = fixture(t);
    const { gameDir, gameAssembly, gameBuild } = readPaths(process.cwd());
    savePaths(cwd, { gameDir, gameAssembly, gameBuild });
    for (const [type, key, w, h, views] of [
      ["wearable", "Images/Armor/Armor_1", 360, 224, 2],
      ["mount", "Images/Mount_Bee", 78, 696, 2],
      ["block", "Images/Tiles_1", 288, 270, 1],
    ]) {
      const bytes = image(w, h);
      writeFileSync(join(cwd, source), bytes);
      const cached = join(assetCacheDir(cwd), type + "_1234abcd.png");
      mkdirSync(assetCacheDir(cwd), { recursive: true });
      writeFileSync(cached, bytes);
      const inline = await tool.execute("test", { type, key, source: cached }, undefined, undefined,
        { cwd, sessionManager: { getEntries: () => [] } });
      assert.equal(inline.details.card, undefined);
      assert.equal(inline.details.preview, undefined);
      assert.equal(inline.details.animationPreview, undefined);
      const seen = new Set();
      for (let i = 0; i < 2; i++) {
        const { content, details } = await run({ type, key });
        assert.deepEqual(inline.content, content.slice(0, -1));
        assert.deepEqual(
          content.map((x) => x.type),
          views === 1
            ? ["text", "image", "text"]
            : ["text", "image", "text", "image", "text"],
        );
        assert.match(content[0].text, /^PASS\nOffline/);
        assert.match(content[0].text, /Left: Original. Right: Replacement/);
        for (let j = 0; j < views; j++) {
          const png = decodePng(Buffer.from(content[2 * j + 1].data, "base64"));
          assert(Math.max(png.width, png.height) <= 1600);
          assert.ok(
            content[j * 2].text.includes(
              png.width + " × " + png.height + " px",
            ),
          );
        }
        const links = content.at(-1).text;
        assert.match(links, /\[Art Card\].*\n\n\[Preview PNG\]/);
        assert.match(links, /\[Finished PNG\].*sample%20%231.png/);
        const paths = [details.card, details.preview];
        if (type === "wearable") {
          assert.match(links, /\[Animation preview\].*\.preview\.apng/);
          paths.push(details.animationPreview);
        } else {
          assert.equal(details.animationPreview, undefined);
        }
        for (const path of paths) {
          assert(!seen.has(path));
          seen.add(path);
          assert(existsSync(resolve(cwd, path)));
        }
        assert.deepEqual(readFileSync(join(cwd, source)), bytes);
      }
    }
  },
);

test("missing source assets and incompatible layout keep a useful preview", async (t) => {
  const { cwd, source, run } = fixture(t);
  writeFileSync(join(cwd, source), image(26, 38));
  const result = await run({ type: "wearable", key: "Images/Armor/Armor_1" });
  assert.match(result.content[0].text, /^PARTIAL\nScene preview unavailable/);
  assert.equal(result.content[1].type, "image");
  assert.equal(result.details.preview, undefined);
  await assert.rejects(
    run({ type: "mount", key: "Images/../../escape" }),
    /INVALID_PATH/,
  );
});

test("only furniture with visible supports describes them in the inline caption", {
  skip: process.env.TERRARIA_ASSET_LIVE !== "1",
}, async (t) => {
  const { cwd, source, run } = fixture(t);
  const { gameDir, gameAssembly, gameBuild } = readPaths(process.cwd());
  savePaths(cwd, { gameDir, gameAssembly, gameBuild });
  for (const [id, w, h, support] of [
    [18, 2048, 40, "floor"],
    [91, 1998, 162, "ceiling"],
    [245, 1152, 54, "wall"],
    [10, 106, 1982, "floor and ceiling"],
    [31, 70, 144, null],
    [380, 72, 144, null],
    [1, 288, 270, null],
  ]) {
    writeFileSync(join(cwd, source), image(w, h));
    const { content, details } = await run({
      type: id === 1 ? "block" : "furniture",
      key: "Images/Tiles_" + id,
    });
    assert.ok(details.card, String(id));
    if (support) {
      assert.ok(content[0].text.includes("The wooden " + support + " "), String(id));
      assert.match(content[0].text, /not part of the furniture texture/);
    } else {
      assert.doesNotMatch(content[0].text, /The wooden|part of the furniture texture/);
    }
    assert.doesNotMatch(readFileSync(join(cwd, details.card), "utf8"), /part of the furniture texture/);
  }
});

test("itemId locates the furniture sheet before and after binding", {
  skip: process.env.TERRARIA_ASSET_LIVE !== "1",
}, async (t) => {
  const { cwd, source, run } = fixture(t);
  const { gameDir, gameAssembly, gameBuild } = readPaths(process.cwd());
  savePaths(cwd, { gameDir, gameAssembly, gameBuild });
  const bytes = image(72, 2038);
  const cached = join(assetCacheDir(cwd), "Tiles_15_f00df00d.png");
  mkdirSync(assetCacheDir(cwd), { recursive: true });
  writeFileSync(cached, bytes);
  writeFileSync(join(cwd, source), bytes);
  const params = { type: "furniture", itemId: 5718 };
  const draft = await run(params);
  assert.equal(draft.details.key, "Images/Tiles_15");
  assert.equal(draft.details.style, 51);
  assert.ok(draft.details.card && draft.details.preview);
  const before = await tool.execute("test", { ...params, source: cached }, undefined, undefined,
    { cwd, sessionManager: { getEntries: () => [] } });
  assert.deepEqual(before.content, draft.content.slice(0, 2));
  assert.equal(before.details.card, undefined);
  assert.equal(before.details.preview, undefined);
  const explicit = await run({ ...params, key: "Images/Tiles_79" });
  assert.equal(explicit.details.key, "Images/Tiles_79");
});

test(
  "a shared sheet previews just the first changed style by default",
  { skip: process.env.TERRARIA_ASSET_LIVE !== "1" },
  async (t) => {
    const { cwd, source, run } = fixture(t);
    const { gameDir, gameAssembly, gameBuild } = readPaths(process.cwd());
    savePaths(cwd, { gameDir, gameAssembly, gameBuild });
    writeFileSync(join(cwd, source), image(72, 2038));
    const params = { type: "furniture", key: "Images/Tiles_15" };
    const multi = await run(params);
    assert.match(multi.content[0].text, /^PASS\n/);
    assert.doesNotMatch(multi.content.map((c) => c.text).join("\n"), /modified styles|NEXT:/);
    assert.equal(multi.content[1].type, "image");
    assert.ok(multi.details.card && multi.details.preview);
    assert.equal(multi.details.itemId, 34);
    const chair = await run({ ...params, itemId: 34 });
    assert.deepEqual(multi.content[1], chair.content[1]);
    assert.deepEqual(
      readFileSync(join(cwd, multi.details.preview)),
      readFileSync(join(cwd, chair.details.preview)),
    );
    assert.equal(chair.details.style, 0);
    assert.match(chair.content[0].text, /Wooden Chair .*style 0/);
    assert.doesNotMatch(chair.content[0].text, /left and right|other style/);
    for (const result of [multi, chair]) {
      const card = readFileSync(join(cwd, result.details.card), "utf8");
      assert.doesNotMatch(card, /Complete sheets|<details/);
      assert.ok(
        card.includes(
          readFileSync(join(cwd, result.details.preview)).toString("base64"),
        ),
      );
      assert.match(result.content.at(-1).text, /\[Finished PNG\]/);
    }
    writeFileSync(join(cwd, source), image(24, 38));
    const mismatch = await run(params);
    assert.match(
      mismatch.content[0].text,
      /^PARTIAL\nScene preview unavailable/,
    );
    assert.equal(mismatch.details.preview, undefined);
    writeFileSync(join(cwd, source), image(90, 16));
    const shared = await run({ ...params, key: "Images/Tiles_723" });
    assert.ok(shared.details.card);
    assert.equal(shared.details.style, 0);
    assert.equal(shared.details.itemId, undefined);
    assert.doesNotMatch(
      shared.content.map((c) => c.text).join("\n"),
      /This sheet contains|NEXT:/,
    );
  },
);

test(
  "mount responses distinguish the selected component from the pose and keep transformations rider-free",
  { skip: process.env.TERRARIA_ASSET_LIVE !== "1" },
  async (t) => {
    const { cwd, source, run } = fixture(t);
    const { gameDir, gameAssembly, gameBuild } = readPaths(process.cwd());
    savePaths(cwd, { gameDir, gameAssembly, gameBuild });
    for (const [key, w, h, caption, pose, related] of [
      [
        "Images/Extra_165",
        54,
        228,
        /drill .*6 frames/i,
        /body frame 0, drill frame 0/i,
        "Images/Extra_155",
      ],
      [
        "Images/Extra_253",
        90,
        780,
        /15 frames/,
        /transformation/i,
        "Images/Extra_254",
      ],
    ]) {
      writeFileSync(join(cwd, source), image(w, h));
      const { content, details } = await run({ type: "mount", key });
      assert.deepEqual(
        content.map((c) => c.type),
        ["text", "image", "text", "image", "text"],
      );
      assert.match(content[0].text, caption);
      assert.match(content[2].text, pose);
      assert.match(content[0].text, /^PASS\n/);
      assert.doesNotMatch(
        content.map((c) => c.text).join(" "),
        /same rider|NEXT:/i,
      );
      assert.equal(
        content[2].text.split("NOTE: ")[1],
        "This mount also uses these original Terraria textures:\n" + related,
      );
      assert.ok(existsSync(resolve(cwd, details.preview)));
    }
  },
);

test(
  "mount notes follow the current pack when a companion is added and removed",
  { skip: process.env.TERRARIA_ASSET_LIVE !== "1" },
  async (t) => {
    const { cwd, modPath, run } = fixture(t);
    const { gameDir, gameAssembly, gameBuild } = readPaths(process.cwd());
    savePaths(cwd, { gameDir, gameAssembly, gameBuild });
    const dir = join(modPath, "pack/Content/Images");
    mkdirSync(dir, { recursive: true });
    for (const [body, extra, width, height] of [
      ["Extra_253", "Extra_254", 90, 780],
      ["Mount_Bee", "Mount_BeeWings", 78, 696],
    ]) {
      const primary = join(dir, body + ".png");
      const companion = join(dir, extra + ".png");
      writeFileSync(primary, image(width, height));
      const inspect = async (source) => {
        const { content } = await run({ type: "mount", source });
        assert.match(content[0].text, /^PASS\n/);
        assert.equal(content.filter((c) => c.type === "image").length, 2);
        return content.map((c) => c.text).join("\n");
      };
      const single = await inspect(primary);
      assert.match(single, /NOTE: .*original Terraria textures/);
      assert.equal(single.split("Images/" + extra).length, 2);
      writeFileSync(companion, image(width, height));
      assert.doesNotMatch(
        await inspect(primary),
        /original Terraria textures|NEXT:/,
      );
      rmSync(primary);
      assert.ok(
        (await inspect(companion)).includes("textures:\nImages/" + body),
      );
      rmSync(companion);
    }
  },
);

test(
  "a particle tile returns the sheets and an explanation without asking for another lookup",
  { skip: process.env.TERRARIA_ASSET_LIVE !== "1" },
  async (t) => {
    const { cwd, source, run } = fixture(t);
    const { gameDir, gameAssembly, gameBuild } = readPaths(process.cwd());
    savePaths(cwd, { gameDir, gameAssembly, gameBuild });
    writeFileSync(join(cwd, source), image(18, 18));
    const { content, details } = await run({
      type: "furniture",
      key: "Images/Tiles_373",
    });
    assert.match(content[0].text, /^PASS\nNOTE: .*particles/);
    assert.doesNotMatch(content[0].text, /NEXT:/);
    assert.equal(content[1].type, "image");
    assert.equal(details.card, undefined);
  },
);
