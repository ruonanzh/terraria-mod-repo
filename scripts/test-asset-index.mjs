import assert from "node:assert/strict";
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { encodePng, decodePng } from "../.pi/lib/art-png.ts";
import { searchAssets } from "../.pi/lib/asset-search.ts";
import register from "../.pi/extensions/find-game-asset.ts";

test("UI and environment searches distinguish states and related resource families", async () => {
  const { addAssetNames } = await import("../.pi/lib/asset-table.ts");
  const aliases = {};
  const keys = ["Inventory_Back", "Inventory_Back9", "Inventory_Back14", "Inventory_Back20", "UI/HotbarRadial_0",
    "Background_0", "Background_7", "Background_50", "Background_51", "Background_235",
    "Moon_0", "Misc/water_0", "Misc/water_2", "Waterfall_2", "Waterfall_3", "Rain", "Dust", "Heart",
    "UI/PlayerResourceSets/FancyClassic/Heart_Fill", "UI/PlayerResourceSets/FancyClassic/Star_Fill"]
    .map(name => "Images/" + name);
  await addAssetNames(join(import.meta.dirname, ".."), aliases, keys);
  const mana = "\u9b54\u529b\u6761";
  assert.ok(!aliases["Images/UI/PlayerResourceSets/FancyClassic/Heart_Fill"].includes(mana));
  assert.ok(aliases["Images/UI/PlayerResourceSets/FancyClassic/Star_Fill"].includes(mana));
  const rows = keys.map(key => ({ key }));
  for (const query of ["\u5feb\u6377\u680f\u9009\u4e2d\u683c", "Hotbar selected"])
    assert.equal(searchAssets(rows, aliases, query)[0].key, "Images/Inventory_Back14");
  assert.equal(searchAssets(rows, aliases, "Hotbar retained")[0].key, "Images/Inventory_Back20");
  for (const [query, wanted] of [
    ["\u68ee\u6797\u80cc\u666f", "Background_50"], ["Forest 1", "Background_51"],
    ["\u5929\u7a7a", "Background_0"], ["\u6708\u76f8", "Moon_0"], ["\u96e8\u6ef4", "Rain"],
    ["\u6c34\u9762", "Misc/water_0"], ["\u8150\u5316\u7011\u5e03", "Waterfall_3"],
    ["Corruption waterfall", "Waterfall_3"], ["\u706b\u7130\u7c92\u5b50", "Dust"],
    ["\u7ea2\u5fc3", "Heart"], ["Inventory_Back9", "Inventory_Back9"],
  ]) {
    const hits = searchAssets(rows, aliases, query);
    assert.ok(hits.slice(0, 3).some(row => row.key === "Images/" + wanted), query);
  }
});

function workspace(t) {
  const cwd = mkdtempSync(join(tmpdir(), "asset-index-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  function write(path, data) {
    const file = join(cwd, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
  }
  return { cwd, write };
}

test("bilingual names link items, worn layers, furniture, pets, bosses and UI to real keys", async (t) => {
  const { addAssetNames } = await import("../.pi/lib/asset-table.ts");
  const { cwd, write } = workspace(t);
  const base = "id\tkey\ten\tzh";
  write(
    "docs/game-data/items.tsv",
    base +
      "\tcreateTile\tcreateWall\tshoot\tuseAmmo\tbuffType\n" +
      "1\tChair\tWooden Chair\t\u6728\u6905\t15\t-1\t0\t0\t0\n" +
      "2\tPack\tHive Pack\t\u8702\u5de2\u80cc\u5305\t-1\t-1\t0\t0\t0\n" +
      "3\tStaff\tImp Staff\t\u5c0f\u9b3c\u6cd5\u6756\t-1\t-1\t375\t0\t126\n",
  );
  write("docs/game-data/equipment.tsv", "id\tbackSlot\n2\t9\n");
  write(
    "docs/game-data/npcs.tsv",
    base +
      "\tboss\tcountsAsBoss\n" +
      "4\tEye\tEye of Cthulhu\t\u514b\u82cf\u9c81\u4e4b\u773c\ttrue\tfalse\n" +
      "5\tDragon\tDragon\t\u9f99\tfalse\ttrue\n",
  );
  write(
    "docs/game-data/asset-links.tsv",
    "sources\ttextures\nNPC_4\tNPC_Head_Boss_0\n",
  );
  write(
    "docs/game-data/asset-groups.tsv",
    "prefix\ten\tzh\n" +
      "NPC\tNPC\t\u89d2\u8272\nBoss\tBoss\t\u9996\u9886\n" +
      "Inventory_Back\tinventory slot\t\u80cc\u666f|\u80cc\u5305\u683c\u5b50\n",
  );
  const rows = [
    "Item_1",
    "Item_2",
    "Acc_Back_9",
    "Tiles_15",
    "NPC_4",
    "NPC_5",
    "NPC_Head_Boss_0",
    "Inventory_Back",
    "Buff_126",
    "Projectile_375",
  ].map((file) => ({ key: "Images/" + file }));
  const aliases = {};
  await addAssetNames(
    cwd,
    aliases,
    rows.map(({ key }) => key),
  );
  const hits = (name, type) =>
    searchAssets(rows, aliases, name, type)
      .filter((item) => item.score === 100)
      .map((item) => item.key);
  assert.deepEqual(hits("\u6728\u6905"), ["Images/Item_1", "Images/Tiles_15"]);
  assert.deepEqual(hits("Hive Pack"), ["Images/Item_2", "Images/Acc_Back_9"]);
  assert.deepEqual(hits("\u8702\u5de2\u80cc\u5305", "Acc_Back"), [
    "Images/Acc_Back_9",
  ]);
  assert.deepEqual(hits("Imp Staff").sort(), [
    "Images/Buff_126",
    "Images/Projectile_375",
  ]);
  assert.deepEqual(hits("Boss"), ["Images/NPC_4", "Images/NPC_5"]);
  assert.deepEqual(hits("Eye of Cthulhu"), [
    "Images/NPC_4",
    "Images/NPC_Head_Boss_0",
  ]);
  for (const text of ["inventory slot", "\u80cc\u5305\u683c\u5b50"])
    assert.deepEqual(hits(text), ["Images/Inventory_Back"]);
});

test("asset lookup reports missing Desktop and workspace tools with one recovery step", async (t) => {
  const { cwd, write } = workspace(t);
  const gameDir = join(cwd, "game");
  write("game/Terraria.exe", "fixture");
  write("game/Content/Images/Item_2.xnb", "fixture");
  write(".gamer-agent.local.json", JSON.stringify({ gameDir, gameAssembly: join(gameDir, "Terraria.exe") }));
  for (const file of [".pi/lib", "tools/find-game-asset-worker.ts", "tools/asset-image.ts"])
    cpSync(file, join(cwd, file), { recursive: true });
  let tool;
  register({ registerTool(t) { tool = t; } });
  const host = process.env.PI_DESKTOP_DOTNET;
  t.after(() => {
    if (host) process.env.PI_DESKTOP_DOTNET = host;
    else delete process.env.PI_DESKTOP_DOTNET;
  });
  delete process.env.PI_DESKTOP_DOTNET;
  const call = (params) => tool.execute("", params, undefined, undefined, { cwd });
  const search = await call({ action: "search", query: "Dirt" });
  assert.equal(search.details.status, "FAIL");
  assert.match(search.content[0].text, /^FAIL: .*\.NET runtime.*\nNEXT: .*Pi Desktop/);
  process.env.PI_DESKTOP_DOTNET = process.execPath;
  const preview = await call({ action: "preview", keys: ["Images/Item_2"] });
  assert.equal(preview.details.status, "FAIL");
  assert.match(preview.content[0].text, /^FAIL: .*XNB Reader.*\nNEXT: Update the workspace/);
});

test("preview selects representative frames and pages by type without cropping extraction", async (t) => {
  const { cwd, write } = workspace(t);
  const gameDir = join(cwd, "game");
  const workshopDir = join(cwd, "105600");
  write(
    ".gamer-agent.local.json",
    JSON.stringify({
      gameDir,
      gameAssembly: join(gameDir, "Terraria.exe"),
      workshopDir,
    }),
  );
  write("game/Terraria.exe", "fixture");
  write("game/Content/Images/Player_Hair_1.xnb", "fixture");
  write(
    "105600/1/workshop.json",
    JSON.stringify({ ContentType: "ResourcePack" }),
  );
  write("105600/1/pack.json", JSON.stringify({ Version: 1 }));
  for (const file of [
    "tools/find-game-asset-worker.ts",
    "tools/asset-image.ts",
    ".pi/lib/asset-worker.ts",
    ".pi/lib/asset-search.ts",
    ".pi/lib/desktop-dotnet.ts",
    ".pi/lib/game-paths.ts",
    ".pi/lib/art-png.ts",
  ]) {
    const target = join(cwd, file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(import.meta.dirname, "..", file), target);
  }
  write(
    ".pi/lib/asset-table.ts",
    `
    export function reader() { throw Error("Workshop PNGs do not need the XNB reader"); }
    export function catalog() {
      return {aliases:{}, dimensions:new Map([
        ["Images/Player_Hair_1",{width:16,height:32}],
        ["Images/Player_Hair_2",{width:16,height:64}],
        ["Images/Player_Hair_3",{width:16,height:32}]
      ])};
    }
  `,
  );
  const rgba = Buffer.alloc(16 * 32 * 4);
  for (let i = 0; i < 16 * 32; i++)
    rgba.writeUInt32BE(i < 16 * 16 ? 0xff0000ff : 0x00ffaaff, i * 4);
  const png = encodePng({ width: 16, height: 32, rgba });
  for (let i = 1; i <= 166; i++)
    write("105600/1/Content/Images/Player_Hair_" + i + ".png", png);
  write("105600/1/Content/Images/Player_HairAlt_1.png", png);
  const table = "docs/game-data/asset-frames.tsv";
  const [a, b, c, d] = [1, 2, 3, 4].map((i) => "Images/Player_Hair_" + i);
  write(
    table,
    "key\tx\ty\twidth\theight\tframeCount\tframeWidth\tframeHeight\tstrideY\r\n" +
      a +
      "\t0\t16\t16\t16\t2\t16\t16\t16\r\n" +
      b +
      "\t0\t0\t16\t16\t4\t16\t16\t16\n" +
      c +
      "\t0\t0\t16\t16\t\t16\t16\t\n",
  );
  let api;
  register({
    registerTool(tool) {
      api = tool;
    },
  });
  const call = (action, params) =>
    api.execute("", { action, source: "1", ...params }, undefined, undefined, {
      cwd,
    });
  const search = await call("search", { source: undefined, query: a });
  assert.deepEqual(
    search.details.items.map((item) => item.source),
    ["vanilla"],
  );
  const full = await call("preview", { keys: [d, b, a] });
  assert.deepEqual(
    full.details.items.map((i) => i.key),
    [d, b, a],
  );
  assert.ok(full.details.items.every((i) => !i.previewRect));
  const one = await call("preview", { keys: [d, b, a], singleFrame: true });
  assert.deepEqual(
    one.details.items.map((i) => i.previewRect),
    [undefined, undefined, [0, 16, 16, 16]],
  );
  assert.notEqual(one.details.preview, full.details.preview);
  assert.equal(decodePng(readFileSync(one.details.items[2].png)).height, 32);
  assert.match(one.content[0].text, /"cropped":1/);
  const selected = await call("preview", { keys: [a], singleFrame: true });
  const frame = decodePng(Buffer.from(selected.content[1].data, "base64"));
  const colors = new Set();
  for (let i = 0; i < frame.rgba.length; i += 4)
    colors.add(frame.rgba.readUInt32BE(i));
  assert.ok(colors.has(0x00ffaaff));
  assert.ok(!colors.has(0xff0000ff));
  const partial = await call("preview", {
    keys: [b, "Images/Missing", a],
    offset: 1,
  });
  assert.equal(partial.details.status, "PARTIAL");
  assert.equal(partial.details.items[0].missing, "Images/Missing");
  assert.equal(partial.details.items[1].key, a);
  assert.match(partial.content[0].text, /NEXT:/);
  const info = await call("info", { key: a });
  assert.deepEqual(info.details.item.layout, {
    frameCount: 2,
    frameWidth: 16,
    frameHeight: 16,
    strideY: 16,
  });
  assert.match(info.content[0].text, /"frameCount":2/);
  assert.deepEqual((await call("info", { key: c })).details.item.layout, {
    frameWidth: 16,
    frameHeight: 16,
  });
  assert.equal((await call("info", { key: b })).details.item.layout, undefined);
  assert.equal((await call("info", { key: d })).details.item.layout, undefined);
  const page = await call("preview", {
    type: "Player_Hair",
    singleFrame: true,
  });
  assert.equal(page.details.total, 166);
  assert.equal(page.details.items[1].key, b);
  assert.equal(page.details.nextOffset, 165);
  assert.equal(page.details.keyFormat, "Images/Player_Hair_<number>");
  assert.ok(page.content[0].text.length < 2500);
  const image = decodePng(Buffer.from(page.content[1].data, "base64"));
  assert.ok(Math.max(image.width, image.height) <= 1600);
  const next = await call("preview", {
    type: "Player_Hair",
    offset: page.details.nextOffset,
  });
  assert.equal(next.details.items[0].key, "Images/Player_Hair_166");
  assert.equal(next.details.nextOffset, undefined);
  const empty = await call("preview", { type: "Nonexistent_group" });
  assert.equal(empty.details.status, "PASS");
  assert.equal(empty.content.length, 1);
  const batch = await call("batch", {
    type: "Player_Hair",
    singleFrame: true,
    offset: 10,
  });
  const list = JSON.parse(readFileSync(batch.details.manifest));
  assert.equal(list.items.length, 166);
  assert.equal(decodePng(readFileSync(list.items[0].png)).height, 32);
  rmSync(join(cwd, table));
  assert.equal(
    (await call("preview", { keys: [a], singleFrame: true })).details.preview,
    (await call("preview", { keys: [a] })).details.preview,
  );
});
