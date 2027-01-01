import assert from "node:assert/strict";
import test from "node:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { decodePng, encodePng } from "../.pi/lib/art-png.ts";
import { newImage } from "../.pi/lib/static-art.ts";

test("mount table preserves independent texture names, frame ranges and seat offsets", () => {
  const [header, ...rows] = readFileSync(new URL("../docs/game-data/mounts.tsv", import.meta.url), "utf8")
    .trimEnd()
    .split(/\r?\n/);
  const columns = header.split("\t");
  const records = rows.map((s) => Object.fromEntries(s.split("\t").map((v, i) => [columns[i], v])));
  const bee = records.find((x) => x.backTexture === "Images/Mount_Bee");
  assert.equal(bee.backTextureExtra, "Images/Mount_BeeWings");
  assert.deepEqual(
    [+bee.totalFrames, +bee.flyingFrameStart, +bee.flyingFrameCount, +bee.bodyFrame],
    [12, 5, 3, 3],
  );
  assert.equal(+bee.playerYOffsets.split(",")[8], 18);
  assert.ok(records.some((x) => x.frontTexture === "Images/Mount_Minecart"));
  for (const row of records) assert.equal(row.playerYOffsets.split(",").length, +row.totalFrames);
});

// A plain XNB, as in test-world-preview.mjs. The fixture does not need a game installation.
function xnb({ width, height, rgba }) {
  const name = Buffer.from("Microsoft.Xna.Framework.Content.Texture2DReader");
  const header = Buffer.concat([
    Buffer.from("XNBw\x05\0"),
    Buffer.alloc(4),
    Buffer.from([1, name.length]),
    name,
    Buffer.alloc(5),
    Buffer.from([1]),
    Buffer.alloc(20),
  ]);
  [0, width, height, 1, rgba.length].forEach((v, i) => header.writeUInt32LE(v, header.length - 20 + i * 4));
  header.writeUInt32LE(header.length + rgba.length, 6);
  return Buffer.concat([header, rgba]);
}

function fixture(t) {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "character scene ")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const gameDir = join(cwd, "Terraria"),
    gameAssembly = join(gameDir, "Terraria.exe");
  const mod = join(cwd, "your_mods", "test");
  mkdirSync(mod, { recursive: true });
  function texture(name, image, pack = false) {
    const path = join(pack ? join(mod, "pack") : gameDir, "Content/Images", name + (pack ? ".png" : ".xnb"));
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, pack ? encodePng(image) : xnb(image));
  }
  for (const n of [0, 1, 2, 10, 11, 12, 15]) texture("Player_0_" + n, newImage(40, n === 15 ? 168 : 1120));
  for (const n of [3, 4, 5, 6, 7, 8, 9, 13]) texture("Player_0_" + n, newImage(360, 224));
  texture("Player_Hair_1", newImage(40, 784));
  writeFileSync(gameAssembly, "");
  writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify({ gameDir, gameAssembly }));
  async function scene(name, original, replacement = original, type = "wearable") {
    const { characterScene } = await import("../tools/scene/character.mjs");
    return characterScene({ cwd, mod, type, key: "Images/" + name, original, replacement });
  }
  return { texture, scene, cwd, mod };
}

const point = (image, x, y, rgba) => image.rgba.writeUInt32BE(rgba, (y * image.width + x) * 4);
const pixel = (bytes, x, y) => {
  const img = decodePng(bytes);
  return img.rgba.readUInt32BE((y * img.width + x) * 4);
};

test("vanilla poses use the same character, front and back split at the arm, companion can come from the pack", async (t) => {
  const { texture, scene } = fixture(t);
  const back = newImage(40, 1120),
    changed = newImage(40, 1120),
    front = newImage(40, 1120);
  for (const y of [16, 7 * 56 + 16]) {
    point(back, 14, y, 0xff0000ff);
    point(changed, 14, y, 0x00ff00ff);
  }
  point(front, 14, 16, 0x0000ffff);
  texture("Acc_Front_3", front);
  const cape = await scene("Acc_Back_5", back, changed);
  assert.equal(cape.companion, "Images/Acc_Front_3");
  assert.deepEqual(cape.frames[0].before, cape.frames[0].after);
  const walk = cape.frames.find((f) => f.pose === 7);
  assert.deepEqual(walk.boxes, [[0, 392, 40, 56]]);
  assert.equal(pixel(walk.before, 18, 18), 0xff0000ff);
  assert.equal(pixel(walk.after, 18, 18), 0x00ff00ff);
  point(front, 14, 16, 0xffff00ff);
  texture("Acc_Front_3", front, true);
  const packed = await scene("Acc_Back_5", back, changed);
  assert.equal(packed.companionFromPack, true);
  assert.equal(pixel(packed.frames[0].before, 18, 18), 0x0000ffff);
  assert.equal(pixel(packed.frames[0].after, 18, 18), 0xffff00ff);
  texture("Acc_Front_3", newImage(40, 60), true);
  assert.equal(await scene("Acc_Back_5", back, changed), undefined);
});

test("sampled layer uses the game's five armor crops and hair before character tint", async (t) => {
  const { scene } = fixture(t);
  const armor = newImage(360, 224);
  point(armor, 82, 120, 0xff0000ff);
  const coat = await scene("Armor/Armor_1", armor);
  const stand = coat.frames[0];
  assert.deepEqual(
    stand.boxes,
    [
      [40, 56],
      [80, 112],
      [0, 0],
      [80, 0],
      [0, 56],
    ].map((a) => [...a, 40, 56]),
  );
  assert.equal(pixel(stand.layerBefore, 2, 8), 0xff0000ff);
  assert.equal(pixel(stand.before, 6, 10), 0xff0000ff);
  const hair = newImage(40, 784);
  point(hair, 20, 10, 0xffffffff);
  const sample = await scene("Player_Hair_2", hair);
  assert.equal(pixel(sample.frames[0].layerBefore, 20, 10), 0xffffffff);
  assert.equal(pixel(sample.frames[0].before, 24, 12), 0x7f4829ff);
  assert.deepEqual(sample.frames.find((f) => f.pose === 7).boxes, [[0, 56, 40, 54]]);
  assert.equal(await scene("Player_Hair_2", newImage(40, 999)), undefined);
  assert.equal(await scene("Armor/Armor_9999", armor), undefined);
});

test("a sword swing uses body poses 1–3 with standing legs, separate from walking", async (t) => {
  const { scene } = fixture(t);
  const coat = await scene("Armor/Armor_3", newImage(360, 224));
  const poses = (s, name) => s.actions.find(a => a.name === name)?.frames.map(i => s.frames[i].pose);
  assert.deepEqual(poses(coat, "Swing"), [1, 2, 3]);
  assert.deepEqual(poses(coat, "Walk"), Array.from({length: 13}, (_, i) => i + 7));
  assert.deepEqual(poses(coat, "Jump"), [5]);
  const legs = await scene("Armor_Legs_1", newImage(40, 1120));
  for (const pose of [1, 2, 3]) {
    const cells = coat.frames.find(f => f.pose === pose).boxes;
    assert.ok(cells.some(([x, y]) => x === (pose + 2) * 40 && y === 0));
    assert.ok(cells.some(([x, y]) => x === (pose + 2) * 40 && y === 112));
    assert.equal(legs.frames.find(f => f.pose === pose).boxes[0][1], 0);
  }
});

test("wearable frame selects a body pose, returns both images and publishes nothing", async (t) => {
  const { texture, cwd, mod } = fixture(t);
  const register = (await import("../.pi/extensions/preview-2d-asset.ts")).default;
  let tool;
  register({registerTool(t) { tool = t; }});
  const coat = newImage(360, 224);
  texture("Armor/Armor_3", coat);
  point(coat, 170, 8, 0xff0000ff);
  texture("Armor/Armor_3", coat, true);
  const source = "your_mods/test/pack/Content/Images/Armor/Armor_3.png";
  const ctx = { cwd, sessionManager: { getEntries: () => [{type:"custom", customType:"mod", data:{modPath:mod}}] } };
  const run = (frame) => tool.execute("preview", {type:"wearable", source, frame}, undefined, undefined, ctx);
  const swing = await run(2);
  assert.deepEqual(swing.content.map(c=>c.type), ["text","image","text","image"]);
  assert.match(swing.content[0].text, /swing pose 2/);
  assert.equal(swing.details.frame, 2);
  assert.notEqual((await run(14)).content[3].data, swing.content[3].data);
  assert.equal((await run(0)).details.frame, 0);
  assert.equal((await run(5)).details.frame, 5);
  await assert.rejects(run(99), /INVALID_FRAME: Player poses: .*Swing 1–3/);
  assert.deepEqual(readdirSync(mod), ["pack"]);
  const full = await run(undefined);
  assert.equal(full.details.frame, 2);
  assert.match(full.content[0].text, /Player poses: Stand 0, Swing 1–3, Jump 5, Walk 7–19/);
  assert.equal(full.content[3].data, swing.content[3].data);
  assert.match(full.content.at(-1).text, /\[Animation preview\]/);
  const apng = readFileSync(join(cwd, full.details.animationPreview));
  assert.ok(apng.indexOf("acTL") > 0);
  assert.ok(apng.readUInt32BE(apng.indexOf("acTL") + 4) >= 18);
  assert.match(readFileSync(join(cwd, full.details.card), "utf8"), /data-label>Swing</);
  await run(2);
  assert.equal(readdirSync(join(mod, ".preview")).length, 3);
});

test("mounted flight decouples body, wings and rider, excludes two spacer rows", async (t) => {
  const { texture, scene } = fixture(t);
  const body = newImage(78, 696),
    wing = newImage(78, 696);
  for (let i = 0; i < 12; i++) {
    point(body, 12, i * 58 + 12, 0xff0000ff);
    point(wing, 13, i * 58 + 12, (i + 1) * 256 + 255);
  }
  texture("Mount_BeeWings", wing);
  texture("Mount_Bee", body);
  const bee = await scene("Mount_Bee", body, body, "mount");
  const fly = bee.actions.find((a) => a.name === "Fly").frames.map((i) => bee.frames[i]);
  assert.equal(new Set(fly.map((f) => [f.pose, f.wing].join("/"))).size, 9);
  assert.equal(bee.totalFrames, 12);
  assert.deepEqual(fly[0].boxes, [[0, 5 * 58, 78, 56]]);
  assert.equal(fly[0].wing, 6);
  assert.equal(pixel(fly[0].before, 18, 26), 0xff0000ff);
  assert.equal(pixel(fly[0].before, 19, 26), 0x000007ff);
  const other = await scene("Mount_BeeWings", wing, wing, "mount");
  assert.equal(other.companion, "Images/Mount_Bee");
  assert.deepEqual(other.frames.find((f) => f.pose === 5 && f.wing === 6).boxes, [[0, 6 * 58, 78, 56]]);
  const bunny = newImage(62, 434);
  const sceneB = await scene("Mount_Bunny", bunny, bunny, "mount");
  assert.equal(sceneB.totalFrames, 7);
  assert.ok(sceneB.actions.some((a) => a.name === "Run"));
  assert.equal(await scene("Mount_Bunny", newImage(62, 432), undefined, "mount"), undefined);
});

test("shared equipment lookup handles standard slots, pose-specific companion and special-sheet fallback", async (t) => {
  const { texture, scene } = fixture(t);
  for (const name of [
    "Armor_Head",
    "Armor_Legs",
    "Acc_Shoes",
    "Acc_Waist",
    "Acc_Neck",
    "Acc_Shield",
    "Acc_Face",
    "Acc_Beard",
  ]) {
    const sheet = newImage(40, 1120);
    const s = await scene(name + "_1", sheet);
    assert.ok(s, name);
    assert.deepEqual(s.frames.find((f) => f.pose === 11).boxes, [[0, 11 * 56, 40, 56]], name);
  }
  const hand = await scene("Accessories/Acc_HandsOn_1", newImage(360, 224));
  assert.deepEqual(hand.frames.find((f) => f.pose === 7).boxes, [[160, 56, 40, 56]]);
  const b = await scene("Acc_Balloon_1", newImage(52, 224));
  assert.equal(b.actions[0].frames.length, 4);
  const w = await scene("Wings_1", newImage(86, 248));
  assert.equal(w.actions.find((a) => a.name === "Fly").frames.length, 4);
  assert.equal(await scene("Wings_40", newImage(86, 1204)), undefined);
  texture("Armor_Head_13", newImage(40, 1120));
  const hat = await scene("Player_HairAlt_1", newImage(40, 784));
  assert.equal(hat.companion, "Images/Armor_Head_13");
  const robe = newImage(360, 224);
  texture("Armor_Legs_88", newImage(40, 1120));
  assert.equal((await scene("Armor/Armor_15", robe)).companion, "Images/Armor_Legs_88");
  texture("Armor/Armor_15", robe);
  assert.equal((await scene("Armor_Legs_88", newImage(40, 1120))).companion, "Images/Armor/Armor_15");
});

test("front-mounted translucent pixels use both Mount.Draw submissions while the raw layer stays untinted", async (t) => {
  const { scene } = fixture(t);
  const cart = newImage(50, 102);
  point(cart, 25, 16, 0x88221180);
  const s = await scene("Mount_Minecart", cart, cart, "mount");
  const raw = decodePng(s.frames[0].layerBefore);
  assert.equal(raw.rgba.readUInt32BE((16 * 50 + 25) * 4), 0x88221180);
  const drawn = decodePng(s.frames[0].before);
  const visible = Array.from(drawn.rgba).filter((a, i) => i % 4 === 3 && a);
  assert.deepEqual(visible, [192]);
  assert.equal(await scene("Extra_253", newImage(48, 450), undefined, "mount"), undefined);
});

test("matching shirt sleeves reload from the pack, unrelated hair and clothes stay constant", async (t) => {
  const { texture, scene } = fixture(t);
  const shirt = newImage(360, 224),
    sleeve = newImage(360, 224),
    hair = newImage(40, 784);
  point(hair, 22, 8, 0xffffffff);
  point(sleeve, 92, 18, 0xffffffff);
  texture("Player_Hair_1", hair, true);
  texture("Player_0_13", sleeve, true);
  const preview = await scene("Player_0_6", shirt);
  assert.equal(preview.companion, "Images/Player_0_13");
  assert.equal(preview.companionFromPack, true);
  assert.equal(pixel(preview.frames[0].before, 16, 20), 0);
  assert.equal(pixel(preview.frames[0].after, 16, 20), 0x4c8abeff);
  assert.equal(pixel(preview.frames[0].after, 26, 10), 0);
  const hat = await scene("Armor_Head_1", newImage(40, 1120));
  assert.deepEqual(hat.frames[0].before, hat.frames[0].after);
  texture("Player_0_13", newImage(360, 224), true);
  const next = await scene("Player_0_6", shirt);
  assert.deepEqual(next.frames[0].before, next.frames[0].after);
});

test("one Molecart pose pairs the three-row body with the six-row drill from either source", async (t) => {
  const { texture, scene } = fixture(t);
  const body = newImage(54, 114),
    drill = newImage(54, 228);
  point(body, 20, 20, 0xff0000ff);
  point(drill, 41, 14, 0x00ff00ff);
  point(drill, 41, 52, 0x0000ffff);
  texture("Extra_155", body);
  texture("Extra_165", drill);
  const cart = await scene("Extra_155", body, body, "mount");
  const tip = await scene("Extra_165", drill, drill, "mount");
  assert.equal(cart.frames.length, 1);
  assert.equal(tip.frames.length, 1);
  assert.equal(cart.totalFrames, 3);
  assert.equal(tip.totalFrames, 6);
  assert.deepEqual(tip.frames[0].boxes, [[0, 0, 54, 36]]);
  assert.deepEqual(cart.frames[0].after, tip.frames[0].after);
  assert.equal(pixel(tip.frames[0].layerAfter, 41, 14), 0x00ff00ff);
  assert.equal(pixel(cart.frames[0].layerAfter, 41, 14), 0);
  assert.ok(decodePng(cart.frames[0].after).rgba.includes(Buffer.from([0, 255, 0, 255])));
});

test("a static toy tank uses body and turret rows of the same sheet", async (t) => {
  const { scene } = fixture(t);
  const tank = newImage(70, 1296);
  point(tank, 30, 12 * 48 + 4, 0xaa42ccff);
  const result = await scene("Extra_168", tank, tank, "mount");
  assert.equal(result.frames.length, 1);
  assert.deepEqual(result.originalLayers, []);
  assert.deepEqual(result.frames[0].boxes, [
    [0, 0, 70, 46],
    [0, 576, 70, 46],
  ]);
  assert.equal(pixel(result.frames[0].layerAfter, 30, 4), 0xaa42ccff);
});

test("only vanilla mount layers remain in the list when some parts come from the pack", async (t) => {
  const { texture, scene } = fixture(t);
  const sheet = newImage(90, 648);
  const preview = () => scene("Mount_Scutlix", sheet, sheet, "mount");
  texture("Mount_ScutlixEyes", sheet);
  texture("Mount_ScutlixEyeGlow", sheet);
  assert.deepEqual((await preview()).originalLayers, [
    "Images/Mount_ScutlixEyes",
    "Images/Mount_ScutlixEyeGlow",
  ]);
  texture("Mount_ScutlixEyes", sheet, true);
  assert.deepEqual((await preview()).originalLayers, ["Images/Mount_ScutlixEyeGlow"]);
});

test("a transformed player shows both wolf layers, with no human pixels", async (t) => {
  const { texture, scene } = fixture(t);
  const head = newImage(40, 1118),
    body = newImage(90, 780),
    arm = newImage(90, 780);
  point(head, 10, 3 * 56 + 10, 0xff00ffff);
  point(body, 20, 20, 0xcc3020ff);
  point(arm, 25, 25, 0x362bacff);
  texture("Player_0_0", head);
  texture("Extra_254", arm);
  const wolf = await scene("Extra_253", body, body, "mount");
  assert.ok(wolf.playerHidden);
  assert.ok(wolf.frames.length > 1);
  const pixels = decodePng(wolf.frames[0].before).rgba;
  assert.equal(pixels.filter((v, i) => i % 4 === 3 && v).length, 2);
});

test("glow affects the riding scene without changing the raw layer or hiding the base", async (t) => {
  const { texture, scene } = fixture(t);
  const base = newImage(54, 114),
    glow = newImage(54, 114),
    modGlow = newImage(54, 114);
  point(base, 4, 30, 0x800000ff);
  point(glow, 4, 30, 0x004000ff);
  point(modGlow, 4, 30, 0x000040ff);
  texture("Mount_MinecartMechGlow", glow);
  texture("Mount_MinecartMechGlow", modGlow, true);
  const cart = await scene("Mount_MinecartMech", base, base, "mount");
  assert.ok(cart.frames.length > 1);
  const [f] = cart.frames;
  assert.deepEqual(f.layerBefore, f.layerAfter);
  assert.equal(pixel(f.layerBefore, 4, 30), 0x800000ff);
  assert.ok(decodePng(f.before).rgba.includes(Buffer.from([64, 64, 0, 255])));
  assert.ok(decodePng(f.after).rgba.includes(Buffer.from([64, 0, 64, 255])));
});
