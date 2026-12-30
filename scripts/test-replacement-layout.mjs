import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const api = () => import("../.pi/lib/replacement-layout.ts");
test("replacement keys use only the pack image path, with explicit draft keys taking priority", async () => {
  const { vanillaKey } = await api();
  const path = "your_mods/one/pack/Content/Images/TownNPCs/Guide_Default.png";
  assert.equal(vanillaKey(path), "Images/TownNPCs/Guide_Default");
  assert.equal(
    vanillaKey(path.replaceAll("/", "\\")),
    "Images/TownNPCs/Guide_Default",
  );
  assert.equal(vanillaKey(path, "Images/NPC_22"), "Images/NPC_22");
  assert.equal(vanillaKey("your_mods/one/.preview/NPC_32.png"), undefined);
  assert.equal(vanillaKey("your_mods/one/modder/assets/NPC_32.png"), undefined);
});
test("original cells preserve the star's cadence, food views and projectile gaps", async () => {
  const { replacementTable } = await api();
  const star = replacementTable("Images/Item_75", 22, 208, {
    frameCount: 8,
    frameWidth: 22,
    frameHeight: 24,
    strideY: 26,
  });
  assert.deepEqual(star.cells[3], [0, 78, 22, 24]);
  assert.deepEqual(
    star.states[0].frames,
    [0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1],
  );
  assert.equal(star.states[0].threshold, 5);
  assert.deepEqual(star.states[1].frames, [...star.states[0].frames, 0]);
  const food = replacementTable(
    "Images/Item_4032",
    28,
    72,
    { frameCount: 3, frameWidth: 28, frameHeight: 22, strideY: 24 },
    true,
  );
  assert.deepEqual(food.cells, [
    [0, 0, 28, 22],
    [0, 24, 28, 24],
    [0, 48, 28, 24],
  ]);
  const proj = replacementTable("Images/Projectile_602", 18, 200, {
    frameCount: 4,
    frameWidth: 18,
    frameHeight: 48,
    strideY: 50,
  });
  assert.deepEqual(proj.cells[3], [0, 150, 18, 48]);
  assert.equal(
    replacementTable("Images/Armor_Head_2", 40, 1118, {}),
    undefined,
  );
  assert.equal(
    replacementTable("Images/NPC_32", 40, 336, {
      frameCount: 3,
      frameWidth: 40,
      frameHeight: 56,
      strideY: 56,
    }),
    undefined,
  );
});
test("P1 indexed layouts never use the representative crop as frame zero", async () => {
  const { replacementTable } = await api();
  for (const row of readFileSync("docs/game-data/asset-frames.tsv", "utf8")
    .trimEnd()
    .split(/\r?\n/)
    .slice(1)) {
    const [key, , , , , count, w, h, step] = row.split("\t");
    if (!count) continue;
    const table = replacementTable(key, +w, +step * +count, {
      frameCount: +count,
      frameWidth: +w,
      frameHeight: +h,
      strideY: +step,
    });
    assert.equal(table.cells[0][1], 0, key);
    assert.equal(table.cells.at(-1)[1], (+count - 1) * +step, key);
  }
});
test("public art tools separate creation, offline edits and cards", async () => {
  const tools = {};
  for (const role of ["generate", "process", "preview"]) {
    const { default: register } = await import(
      "../.pi/extensions/" + role + "-2d-asset.ts"
    );
    register({
      registerTool(t) {
        tools[role] = t.parameters.properties ?? t.parameters;
      },
    });
  }
  for (const name of ["generate", "process"])
    assert.ok(!("preview" in tools[name]));
  for (const key of ["key", "actions", "frame", "frames", "duration"])
    assert.ok(key in tools.preview, key);
  assert.ok("key" in tools.process && "outline" in tools.process);
});
test("JS example replaces a single sample and leaves every other byte intact", async () => {
  const { replaceFrames } = await import("../reference/art/replace-frames.mjs");
  const ref = { width: 22, height: 208, rgba: Buffer.alloc(22 * 208 * 4, 17) };
  const patch = { width: 22, height: 24, rgba: Buffer.alloc(22 * 24 * 4, 127) };
  const actual = replaceFrames(ref, patch, 3);
  const expected = Buffer.from(ref.rgba);
  patch.rgba.copy(expected, 22 * 78 * 4);
  assert.deepEqual(actual.rgba, expected);
  assert.ok(ref.rgba.every((x) => x === 17));
});
test("comparison captions explain paired rows and distinguish a sheet from a cropped frame", async () => {
  const { comparisonCaption } =
    await import("../.pi/lib/comparison-caption.ts");
  const data = {
    type: "animation",
    key: "Images/NPC_32",
    width: 40,
    height: 336,
    frameWidth: 40,
    frameHeight: 56,
    frames: 6,
    zoom: "3×",
    original: true,
  };
  const text = comparisonCaption(data);
  assert.match(
    text,
    /Original sheet: 40 × 336 px.*Frame size: 40 × 56 px.*Frames: 6.*Top row.*Bottom row.*3×/s,
  );
  assert.match(
    comparisonCaption({ ...data, wrapped: true }),
    /Top group.*Bottom group/s,
  );
  assert.doesNotMatch(
    comparisonCaption({ ...data, original: false, key: undefined }),
    /Original|replacement/i,
  );
});
test("art responses preserve text, inline image and the two clickable links in order", async () => {
  const { artReply } = await import("../.pi/lib/art-commands.ts");
  const r = await artReply(undefined, async () => ({
    ok: true,
    path: "your_mods/a/item #1.png",
    card: "your_mods/a/card.modpage.html",
    artPreview: [
      { image: Buffer.from("data"), caption: "Offline comparison." },
    ],
  }));
  assert.deepEqual(
    r.content.map((x) => x.type),
    ["text", "image", "text"],
  );
  assert.match(r.content[0].text, /^PASS\nOffline comparison/);
  assert.match(
    r.content[2].text,
    /\[Art Card\].*\[Finished PNG\]\(your_mods\/a\/item%20%231.png\)/s,
  );
  assert.equal(r.details.artPreview, undefined);
});
