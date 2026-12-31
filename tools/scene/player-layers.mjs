// Adapted from tools/player/{body,try-on}.mjs in tmodloader-mod-repo.
import { layout } from "../../.pi/lib/art-layout.ts";

const coat = layout("equipment", { template: "coat" }, 360, 224);
function armCells(side) {
  const state = coat.states.find((s) => s.name === side + " arm by body frame");
  return state.frames.map((i) => coat.cells[i]);
}
const frontArms = armCells("front"),
  backArms = armCells("back");

// Right-facing, unlit starter colors. No player files or client state.
const skin = "#e99361",
  hair = "#7f4829",
  eyes = "#437f95";
const shirt = "#4c8abe",
  undershirt = "#991b21",
  pants = "#26334a",
  shoes = "#543931";
const male = new Set([0, 1, 2, 3, 8]);
const clothing = new Set([4, 6, 8, 11, 12, 13, 14]);

// PlayerDataInitializer: most skin and eye textures are shared across variants.
export function playerKey(variant, n) {
  const id = clothing.has(n) ? variant : !male.has(variant) && [3, 5, 7, 9, 10].includes(n) ? 4 : 0;
  return "Images/Player_" + id + "_" + n;
}

// Terraria 1.4.6.2 Player.GetHairSettings, PlayerDrawSet and ArmorIDs.
const backHair = new Set([
  6, 51, 52, 53, 54, 55, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 90,
  91, 92, 93, 95, 96, 97, 98, 99, 101, 102, 103, 105, 106, 107, 108, 109, 110, 111, 113, 114, 115, 133, 134,
  146, 162,
]);
const fullHair = new Set([
  10, 12, 28, 42, 62, 97, 106, 113, 116, 119, 133, 138, 139, 163, 178, 181, 191, 198, 217, 218, 220, 222, 224,
  225, 228, 229, 230, 232, 235, 238, 242, 243, 244, 245, 272, 273, 274, 277, 284, 290,
]);
const hatHair = new Set([
  13, 14, 15, 16, 18, 21, 24, 25, 26, 29, 40, 44, 51, 56, 59, 60, 63, 64, 65, 67, 68, 69, 81, 92, 94, 95, 100,
  114, 121, 126, 130, 136, 140, 143, 145, 158, 159, 161, 182, 184, 190, 195, 215, 216, 219, 223, 226, 227,
  231, 233, 234, 262, 263, 264, 265, 267, 275, 279, 280, 281, 286, 289, 292,
]);
const visibleHands = new Set([
  10, 11, 12, 13, 14, 15, 16, 20, 36, 38, 39, 40, 41, 42, 43, 44, 45, 50, 52, 53, 57, 58, 59, 60, 61, 62, 63,
  64, 68, 74, 76, 77, 78, 81, 85, 86, 87, 88, 98, 99, 100, 103, 104, 165, 166, 167, 168, 169, 171, 180, 181,
  182, 183, 184, 185, 186, 187, 188, 189, 191, 192, 196, 197, 198, 199, 202, 203, 209, 210, 211, 213,
]);
const jumpShoulders = new Set([
  177, 190, 95, 46, 73, 92, 24, 54, 55, 56, 65, 66, 67, 69, 70, 71, 75, 105, 106, 175, 176, 182, 183, 187,
  194, 197, 198, 201, 204, 226, 227, 229, 239, 259,
]);

// Main.OffsetsPlayerOffhand.
const offhand = [
  [14, 20],
  [14, 20],
  [14, 20],
  [14, 18],
  [14, 20],
  [16, 4],
  [16, 16],
  [18, 14],
  [18, 14],
  [18, 14],
  [16, 16],
  [16, 16],
  [16, 16],
  [16, 16],
  [14, 14],
  [14, 14],
  [12, 14],
  [14, 16],
  [16, 16],
  [16, 16],
];

function shoulderX(armor, pose) {
  if (pose < 7) return 0;
  if (armor === 204) return pose <= 9 ? -2 : pose >= 15 && pose <= 17 ? 2 : 0;
  if (armor === 201) return pose <= 10 ? -2 : [15, 16].includes(pose) ? 2 : 0;
  if (armor === 101) return pose <= 10 ? -2 : pose >= 14 && pose <= 17 ? 2 : 0;
  if (armor === 183 && pose >= 14 && pose <= 17) return [15, 16].includes(pose) ? 2 : 0;
  if ([55, 71, 183, 207].includes(armor))
    return pose <= 10 && armor !== 207 ? -4 : pose >= 15 && pose <= 17 ? 0 : -2;
  return 0;
}

// PlayerDrawSet.CreateCompositeData. Preserve the source rectangle and destination
// of every draw call so the same list can produce the untinted layer and the scene.
export function playerLayers(gear, pose, legRow = pose, phase = 0) {
  const { variant = 0, style = 1, ids = {}, keys = {}, width = 40 } = gear;
  const { head, body, leg, front, face, balloon, wing } = ids;
  const layers = [];
  const add = (key, crop, dx = 0, dy = 0, tint) => {
    if (key) layers.push({ key, crop, dx, dy, tint });
  };
  const cell = (row, col = 0, w = 40, h = 56) => [col * 40, row * 56, w, h];
  const regular = cell(pose),
    legs = cell(legRow);
  const equip = (slot, crop = regular, dx = 0, dy = 0, tint) => add(keys[slot], crop, dx, dy, tint);
  const player = (n, tint, crop = regular, dy = 0) => {
    const key = playerKey(variant, n);
    if (gear.sitting && crop === legs) {
      // PlayerDrawLayers.DrawSittingLegs bends the legs in three strips.
      for (let i = 2; i >= 0; i--)
        add(key, [0, legs[1] + 42 + 2 * i, 40, i === 2 ? 10 : 2], 2 + 2 * i, 42, tint);
    } else add(key, crop, 0, dy, tint);
  };
  const bob = [7, 8, 9, 14, 15, 16].includes(pose) ? -2 : 0;
  const female = male.has(variant) ? 0 : 2;
  const torso = cell(female, pose === 5 ? 1 : 0),
    backArm = backArms[pose],
    frontArm = frontArms[pose];
  const backShoulder = cell(female + 1, 1),
    frontShoulder = cell(female + 1);
  const bareTop = ![21, 22, 82, 83, 93].includes(body);
  const showShoulders =
    ![8, 11, 15, 16, 17].includes(front) && (!body || pose !== 5 || jumpShoulders.has(body));
  const alt = hatHair.has(head),
    long = backHair.has(style - 1);
  const hideHair = [2, 3, 4, 19].includes(face) || (head && !alt && !fullHair.has(head));
  const hairLayer = (height) =>
    add(
      "Images/Player_Hair" + (alt ? "Alt" : "") + "_" + style,
      cell(Math.max(0, pose - 6), 0, 40, height),
      style === 165 ? -2 : 0,
      style === 164 && !alt ? -2 : 0,
      hair,
    );
  if (long && !hideHair) hairLayer(54);
  equip("headBack");
  equip("back");
  if (wing) {
    const h = gear.height / 4;
    const [dx, dy] = { 5: [4, -4], 27: [3, 0], 41: [-1, 0], 12: [-1, -1] }[wing] ?? [0, 0];
    equip("wing", [0, h * phase, width, h], 11 + dx - Math.floor(width / 2), 33 + dy - Math.floor(h / 2));
  }
  if (balloon && balloon !== 18) {
    const [x, y] = offhand[pose];
    equip("balloon", [0, phase * 56, width, 56], x - 20, y - 24);
  }
  if (bareTop) player(3, skin, torso, bob);
  const hideLegs = ids.shoe === 15;
  if (
    !hideLegs &&
    body !== 93 &&
    ![20, 21, 55, 63, 67, 106, 138, 140, 143, 214, 215, 216, 217, 222, 226, 228].includes(leg)
  )
    player(10, skin, legs);
  if (bareTop) {
    player(7, skin, backArm, bob);
    player(5, skin, backArm, bob);
  }
  if (body) {
    if (showShoulders) equip("body", backShoulder, 0, bob);
    equip("body", backArm, 0, bob);
  } else {
    player(8, undershirt, backArm, bob);
    if (balloon === 18) equip("balloon");
    player(13, shirt, backArm, bob);
  }
  equip("handOff", backArm, 0, bob);
  if (!hideLegs) {
    if (leg) {
      if (leg !== 169) equip("leg", legs, leg === 226 ? -6 : 0);
    } else {
      player(11, pants, legs);
      player(12, shoes, legs);
    }
  }
  equip("shoe", legs);
  if (body) equip("body", torso, 0, bob);
  else {
    if ([3, 7, 8].includes(variant)) player(14, shirt);
    for (const frame of [backShoulder, torso]) {
      player(4, undershirt, frame, bob);
      player(6, shirt, frame, bob);
    }
  }
  equip("waist", [5, 10, 12, 17].includes(ids.waist) ? regular : legs);
  equip("neck");
  const neckFront = front === 13 || (front === 6 && pose === 5);
  if (neckFront) equip("front");
  if (![38, 135, 269, 282, 288].includes(head)) {
    player(0, skin);
    player(1);
    player(2, eyes);
    player(15, skin, cell(0), bob);
  }
  const helmet = () =>
    equip(
      "head",
      cell(pose, 0, 40, [14, 56, 69, 114, 158, 180].includes(head) ? 48 : 56),
      0,
      head === 268 ? -6 : head === 275 ? -4 : 0,
      [274, 277].includes(head) ? skin : undefined,
    );
  if (fullHair.has(head)) helmet();
  if (face === 5) equip("face");
  if (!hideHair) hairLayer(long ? 26 : 54);
  if (!fullHair.has(head)) helmet();
  equip("beard", regular, 0, 0, ids.beard > 1 ? hair : undefined);
  if (face !== 5) equip("face", regular, 0, face === 19 ? -6 : 0);
  if (!neckFront) equip("front", cell(pose, 0.5, 20), 20);
  if (gear.mountFront) layers.push(...gear.mountFront);
  equip("shield", cell(pose, 0, width));
  const over = pose !== 5 && body !== 190;
  for (const frame of over ? [frontArm, frontShoulder] : [frontShoulder, frontArm]) {
    const arm = frame === frontArm;
    if (bareTop && (!body || arm)) player(7, skin, frame, bob);
    if (body && arm && visibleHands.has(body)) player(9, skin, frame, bob);
    if (!arm && !showShoulders) continue;
    if (body) equip("body", frame, arm ? 0 : shoulderX(body, pose), bob);
    else {
      player(8, undershirt, frame, bob);
      player(13, shirt, frame, bob);
      if (!arm) player(6, shirt, frame, bob);
    }
  }
  const oldHand = pose >= 7 && [8, 12, 17].includes(ids.handOn);
  if (oldHand) equip("walkingHand");
  else equip("handOn", frontArm, 0, bob);
  if (!neckFront) equip("front", cell(pose, 0, 20));
  return layers;
}
