// Worker-only Resource Pack comparisons. Adapted from tools/player/try-on.mjs.
// Both sides use the same starter, pose, equipment and anchoring.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { slots } from "../../.pi/lib/asset-table.ts";
import { decodePng, encodePng, MAX_IMAGE_PIXELS } from "../../.pi/lib/art-png.ts";
import { readChecked } from "../../.pi/lib/art-tool-files.ts";
import { overlay } from "../../.pi/lib/art-wear.ts";
import { readPaths, vanillaContentDir } from "../../.pi/lib/game-paths.ts";
import { cropPixels } from "../../.pi/lib/static-art.ts";
import { readXnbTexture } from "../../vendor/tmodmanager/sprites.mjs";
import { playerKey, playerLayers } from "./player-layers.mjs";

function table(file) {
  const url = new URL("../../docs/game-data/" + file + ".tsv", import.meta.url);
  const [header, ...rows] = readFileSync(url, "utf8").trimEnd().split(/\r?\n/);
  const columns = header.split("\t");
  return rows.map((row) => Object.fromEntries(row.split("\t").map((v, i) => [columns[i], v])));
}

const stems = Object.entries(slots).map(([column, prefixes]) => [column.slice(0, -4), prefixes[0]]);
const equipKey = (part, id) => "Images/" + slots[part + "Slot"][0] + "_" + id;
const slotNumber = (key) => Number(key.split("_").at(-1));

function outfit(key, { width, height }) {
  const hair = key.match(/^Images\/Player_Hair(Alt)?_([1-9]\d*)$/);
  const player = key.match(/^Images\/Player_(\d+)_(\d+)$/);
  let ids = {},
    variant = 0,
    style = 1,
    headBack;
  if (hair) {
    if (height !== 784 || ![40, 42].includes(width)) return;
    style = +hair[2];
    // A hat that uses the alternate hair texture (Player.GetHairSettings).
    if (hair[1]) ids.head = 13;
  } else if (player) {
    variant = +player[1];
    const piece = +player[2];
    if (variant > 9 || piece > 15 || playerKey(variant, piece) !== key) return;
    // Player_?_9 is the exposed hand under short sleeves.
    if (piece === 9) ids.body = 10;
    if ([3, 4, 5, 6, 7, 8, 9, 13].includes(piece)) {
      if (width !== 360 || height !== 224) return;
    } else if (width !== 40 || (piece === 15 ? height !== 168 : ![1118, 1120].includes(height))) return;
  } else {
    const links = table("asset-links").filter((l) => /^Armor/.test(l.sources));
    const stem = key.slice(7);
    const relation = links.find((l) => l.textures.split(" ").includes(stem));
    const parent = relation?.sources ?? stem;
    const part = stems.find(([, prefix]) => parent === prefix + "_" + slotNumber(parent))?.[0];
    if (!part) return;
    // Several items can share a texture. Prefer its simplest complete outfit.
    const rows = table("equipment").filter((row) => +row[part + "Slot"] === slotNumber(parent));
    const choices = rows.map((row) =>
      Object.fromEntries(stems.map(([p]) => [p, +row[p + "Slot"]]).filter(([, id]) => id > 0)),
    );
    if (!choices.length) return;
    ids = choices.sort((a, b) => Object.keys(a).length - Object.keys(b).length)[0];
    if (part === "body") {
      for (const link of links.filter((l) => l.sources === parent)) {
        const others = link.textures.split(" ");
        for (const name of others) {
          const dest = stems.find(([, prefix]) => name === prefix + "_" + slotNumber(name))?.[0];
          if (!dest || (ids[dest] && name !== stem)) continue;
          if (dest === "leg" && name === stem && others.indexOf(name) > 0) variant = 4;
          if (name === "Acc_Back_23" && name === stem) variant = 4;
          ids[dest] = slotNumber(name);
        }
      }
      if (ids.body === 81) ids.leg = 169;
    } else if (part === "head" && ids.head !== 201) {
      const other = links.find((l) => l.sources === parent)?.textures;
      if (other) headBack = "Images/" + other;
    } else if (part === "leg" || part === "head") {
      // Player.SetMatch changes a subset of leg IDs based on sex.
      const maleAlt = [57, 83, 84, 132, 154, 158].includes(ids.leg);
      if (relation) ids[part] = slotNumber(stem);
      if (maleAlt ? !relation : relation) variant = 4;
    }

    if ((part === "body" && !relation) || part === "handOn" || part === "handOff") {
      if (width !== 360 || ![224, 448].includes(height)) return;
    } else if (part === "wing") {
      // The other wing sheets use custom draw code, not a four-row animation.
      if (![240, 248, 264].includes(height) || ![86, 104, 108, 110].includes(width)) return;
    } else if (part === "balloon" && ids.balloon !== 18) {
      if (![52, 56].includes(width) || height !== 224) return;
    } else if (
      !(part === "shield" ? [40, 42, 44].includes(width) : width === 40) ||
      ![1118, 1120].includes(height)
    )
      return;
  }
  const keys = Object.fromEntries(Object.entries(ids).map(([p, n]) => [p, equipKey(p, n)]));
  if (player) {
    // Torso and sleeves are separate textures. Keep unrelated clothing, hair
    // and skin identical across the two views.
    const pair = { 4: 8, 8: 4, 6: 13, 13: 6 }[+player[2]];
    if (pair) keys.sleeve = playerKey(variant, pair);
  }
  if (headBack) keys.headBack = headBack;
  if ([8, 12, 17].includes(ids.handOn)) keys.walkingHand = "Images/" + slots.handOnSlot[1] + "_" + ids.handOn;
  return { keys, ids, variant, style, width, height };
}

const range = (start, count) => Array.from({ length: count }, (_, i) => start + i);
function worn(key, original) {
  const gear = outfit(key, original);
  if (!gear) return;
  const { wing, balloon } = gear.ids;
  const moving = balloon && balloon !== 18;
  const frames = [],
    actions = [];
  function action(name, poses) {
    const indices = poses.map(
      ([pose, phase]) => frames.push({ pose, layers: playerLayers(gear, pose, pose, phase) }) - 1,
    );
    actions.push({ name, frames: indices });
  }
  action("Stand", moving ? range(0, 4).map((p) => [0, p]) : [[0, wing ? 2 : 0]]);
  action(
    "Walk",
    range(7, 13).map((p, i) => [p, moving ? i % 4 : wing ? 2 : 0]),
  );
  if (wing)
    action(
      "Fly",
      range(0, 4).map((i) => [5, i]),
    );
  else action("Jump", [[5, 0]]);
  const all = frames.flatMap((f) => f.layers);
  const left = Math.min(-4, ...all.map((l) => l.dx - 2));
  const top = Math.min(-2, ...all.map((l) => l.dy));
  const w = Math.max(44, ...all.map((l) => l.dx + l.crop[2])) - left;
  const h = Math.max(62, ...all.map((l) => l.dy + l.crop[3] + 2)) - top;
  return { frames, actions, size: [w, h], offset: [-left, -top], keys: Object.values(gear.keys) };
}

const mountParts = ["backTexture", "backTextureExtra", "frontTexture", "frontTextureExtra"];
function mounted(key, { width, height }) {
  const row = table("mounts").find((m) => mountParts.some((p) => m[p] === key));
  if (!row || row.playerHidden === "true") return;
  // Skip mounts needing a second origin, a render target, a moving extra part
  // or a separate lighting pass. Mount.Draw treats these as special cases.
  if (
    mountParts.some((p) => row[p + "Glow"]) ||
    [
      "QueenSlime",
      "Scutlix",
      "WitchBroom",
      "CoffinMinecart",
      "PirateMinecart",
      "Santank",
      "DiggingMoleMinecart",
      "GolfCartSomebodySaveMe",
    ].includes(row.key)
  )
    return;
  const totalFrames = +row.totalFrames;
  const seats = row.playerYOffsets.split(",").map(Number);
  const h = height / totalFrames;
  if (!Number.isInteger(h) || h <= 2 || seats.length !== totalFrames || width % 2 || h % 2) return;
  const layerName = mountParts.find((p) => row[p] === key);
  const keys = mountParts.map((p) => row[p]).filter(Boolean);
  const xOffset = +row.xOffset;
  const yOffset = +row.yOffset - Math.floor((42 + Number(row.heightBoost)) / 2) - h / 2;
  const cx = Math.max(24, width / 2 + Math.abs(xOffset) + 4);
  const bottom = Math.max(68, 50 + Math.max(...seats), 4 - yOffset);
  const size = [2 * cx, bottom + Math.max(8, yOffset + h + 2)];
  const frames = [],
    actions = [];
  const independent = !!row.backTextureExtra && +row.flyingFrameCount > 0;
  function index(pose, wing) {
    const existing = frames.findIndex((f) => f.pose === pose && f.wing === wing);
    if (existing >= 0) return existing;
    const rear = [],
      front = [];
    for (const part of mountParts) {
      if (!row[part]) continue;
      const n = part === "backTextureExtra" ? wing : pose;
      if (
        row.key === "Rudolph" &&
        part === "frontTexture" &&
        pose >= +row.idleFrameStart &&
        pose < +row.idleFrameStart + +row.idleFrameCount
      )
        continue;
      // Mount.Draw adds a second draw call even when no glow texture is
      // present. This matters for semi-transparent replacement pixels.
      const layer = {
        key: row[part],
        crop: [0, n * h, width, h - 2],
        dx: cx + xOffset - width / 2,
        dy: bottom + yOffset,
        repeat: 2,
      };
      if (part.startsWith("back")) rear.push(layer);
      else front.push(layer);
    }
    const legRow = ["SpookyWood", "DarkMageBook", "WitchBroom"].includes(row.key) ? 0 : 6;
    const rider = playerLayers({ mountFront: front }, +row.bodyFrame, legRow);
    for (const layer of rider) {
      if (front.includes(layer)) continue;
      layer.dx += cx - 20;
      layer.dy += bottom - 52 - seats[pose];
    }
    return frames.push({ pose, ...(independent ? { wing } : {}), layers: [...rear, ...rider] }) - 1;
  }
  const seq = (field) => range(+row[field + "FrameStart"], +row[field + "FrameCount"]);
  if (independent) {
    // Mount.UpdateFrame state 2. At zero fatigue the extra counter advances
    // six ticks per update. Begin one wing beat into the observed flight loop.
    const bodies = seq("inAir"),
      wings = seq("flying");
    const delay = +row.flyingFrameDelay / 6;
    const steps = +row.inAirFrameDelay / delay;
    const indices = bodies.flatMap((p, i) =>
      range(0, steps).map((j) => index(p, wings[(i * steps + j + 1) % wings.length])),
    );
    actions.push({ name: "Fly", frames: indices, duration: (indices.length * delay) / 60 });
  }
  for (const [name, field] of [
    ["Stand", "standing"],
    ["Run", "running"],
    ["Fly", "flying"],
    ["Jump", "inAir"],
    ["Idle", "idle"],
    ["Swim", "swim"],
  ]) {
    if (independent && ["Fly", "Jump"].includes(name)) continue;
    const indices = seq(field).map((p) => index(p, independent ? (name === "Idle" ? p : 0) : undefined));
    if (!indices.length || actions.some((a) => a.frames.join() === indices.join())) continue;
    actions.push({ name, frames: indices });
  }
  return { frames, actions, totalFrames, layerName, size, offset: [0, 0], keys };
}

const sameSize = (a, b) => a.width === b.width && a.height === b.height;
function textures({ cwd, mod, key, original, replacement }, plan) {
  const { gameDir, gameAssembly } = readPaths(cwd);
  if (!gameDir) return;
  const content = vanillaContentDir(gameDir, gameAssembly ?? join(gameDir, "Terraria.exe"));
  const before = new Map([[key, original]]),
    after = new Map([[key, replacement]]);
  const packed = [];
  for (const { layers } of plan.frames)
    for (const layer of layers) {
      const name = layer.key;
      if (!before.has(name)) {
        const related = plan.keys.includes(name);
        const bytes = related ? readChecked(cwd, join(mod, "pack", "Content", name + ".png")) : undefined;
        let base, changed;
        try {
          const xnb = readFileSync(join(content, name + ".xnb"));
          if (xnb[5] & 128 && xnb.readUInt32LE(10) > MAX_IMAGE_PIXELS * 4 + 65536) return;
          base = readXnbTexture(xnb);
          changed = bytes ? decodePng(bytes) : base;
        } catch {
          return;
        }
        if (!sameSize(base, changed) || (plan.totalFrames && related && !sameSize(base, original))) return;
        if (bytes) packed.push(name);
        before.set(name, base);
        after.set(name, changed);
      }
      const { width, height } = before.get(name);
      const [x, y, w, h] = layer.crop;
      // Some player sheets end with the final two padding rows omitted.
      if (height === 1118 && y === 1064 && h === 56) layer.crop = [x, y, w, 54];
      if (x + w > width || y + layer.crop[3] > height) return;
    }
  const companion = packed[0] ?? plan.keys.find((k) => k !== key && before.has(k));
  return { before, after, companion, companionFromPack: packed.length > 0 };
}

function draw(layers, size, [ox, oy], images) {
  const pieces = layers.flatMap(({ key, crop, dx, dy, tint, repeat = 1 }) =>
    Array.from({ length: repeat }, () => ({ source: key, crop, tint, offset: [dx + ox, dy + oy] })),
  );
  // The high seat on an idle mount may move transparent rider padding above the panel.
  const pad = Math.max(0, ...pieces.map((p) => -p.offset[1]));
  for (const p of pieces) p.offset[1] += pad;
  const image = overlay([size[0], size[1] + pad], pieces, [], (name) => images.get(name));
  return encodePng(pad ? cropPixels(image, [0, pad, ...size]) : image);
}

export async function characterScene(options) {
  const { type, key, original, replacement } = options;
  if (!sameSize(original, replacement)) return;
  const plan =
    type === "mount" ? mounted(key, original) : type === "wearable" ? worn(key, original) : undefined;
  if (!plan?.frames.length) return;
  const images = textures(options, plan);
  if (!images) return;
  const { before, after, companion, companionFromPack } = images;
  const frames = [];
  const indices = new Map();
  for (const [i, { layers, ...state }] of plan.frames.entries()) {
    const parts = layers.filter((l) => l.key === key).map(({ key, crop, dx, dy }) => ({ key, crop, dx, dy }));
    if (!parts.length) continue;
    const boxes = parts.map((p) => p.crop);
    const left = Math.min(...parts.map((p) => p.dx)),
      top = Math.min(...parts.map((p) => p.dy));
    const w = Math.max(...parts.map((p) => p.dx + p.crop[2])) - left;
    const h = Math.max(...parts.map((p) => p.dy + p.crop[3])) - top;
    indices.set(i, frames.length);
    frames.push({
      ...state,
      boxes,
      before: draw(layers, plan.size, plan.offset, before),
      after: draw(layers, plan.size, plan.offset, after),
      layerBefore: draw(parts, [w, h], [-left, -top], before),
      layerAfter: draw(parts, [w, h], [-left, -top], after),
    });
  }
  if (!frames.length) return;
  const actions = plan.actions
    .map((a) => ({ ...a, frames: a.frames.filter((i) => indices.has(i)).map((i) => indices.get(i)) }))
    .filter((a) => a.frames.length);
  return {
    frames,
    actions,
    companion,
    companionFromPack,
    layerName: plan.layerName,
    totalFrames: plan.totalFrames,
  };
}
