// Adapted from tmodloader-mod-repo/scripts/asset-frames.mjs and tools/player/xnb.mjs.
import { spawn } from "node:child_process";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { reader } from "../.pi/lib/asset-table.ts";

const customNPC = new Set([564, 565, 576, 577, 594, 657, 668]);
const customProjectile = new Set([836, 908, 957, 962, 963, 1092, 1130]);
const equipment =
  /^(Player_Hair(?:Alt)?|Armor_Head|Armor_Legs|Acc_(?:Back|Front|Shoes|Waist|Neck|Shield|Face|Beard|HandsOn|HandsOff|Balloon))_\d+$/;

export function representative(key, image, count) {
  const { width, height, rgba } = image;
  const player = equipment.test(key.slice(7));
  if (player) {
    if (
      ![784, 1118, 1120].includes(height) &&
      !(key.startsWith("Images/Acc_Balloon_") && height === 224)
    )
      return;
  } else if (!(count > 1) || height % count) return;
  const stride = player ? 56 : height / count;
  // DrawAnimationVertical.GetFrame excludes the last two rows of each cell.
  // Main.DrawProj also trims two rows from these projectile frames.
  const gap =
    key.startsWith("Images/Item_") ||
    /^Images\/Projectile_(602|703)$/.test(key);
  const sample = stride - (gap ? 2 : 0);
  if (sample <= 0) return;
  // The idle pose can be empty. A preview crop alone does not specify the layout.
  for (let y = 0; y < height; y += stride) {
    const h = Math.min(sample, height - y);
    for (let i = y * width * 4 + 3; i < (y + h) * width * 4; i += 4) {
      if (rgba[i])
        return {
          key,
          x: 0,
          y,
          width,
          height: h,
          frameCount: player ? "" : count,
          frameWidth: player ? "" : width,
          frameHeight: player ? "" : sample,
          strideY: player ? "" : stride,
        };
    }
  }
}

export async function assetFrames(root, content, data, files, links) {
  const counts = new Map();
  for (const n of data.npcs)
    if (!customNPC.has(n.type)) counts.set("NPC_" + n.type, n.npcFrameCount);
  for (const p of data.projectiles)
    if (![160, 165].includes(p.aiStyle) && !customProjectile.has(p.id))
      counts.set("Projectile_" + p.id, p.projFrames);
  for (const i of data.items) counts.set("Item_" + i.id, i.animationFrameCount);
  // Town NPC variants share the NPC animation. Portraits and head icons do not.
  for (const line of links.trimEnd().split(/\r?\n/).slice(1)) {
    const [source, targets] = line.split("\t");
    for (const target of targets.split(" "))
      if (/^TownNPCs\/(?!Portraits\/)/.test(target))
        counts.set(target, counts.get(source));
  }
  const child = spawn("dotnet", [await reader(root, "dotnet")], {
    windowsHide: true,
  });
  const closed = new Promise((done) => child.once("close", done));
  const lines = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();
  const result = [];
  try {
    for (const [name, path] of files) {
      const count = counts.get(name);
      if (!(count > 1) && !equipment.test(name)) continue;
      child.stdin.write(join(content, "Images", path) + "\n");
      const { value } = await lines.next();
      const { width, height, rgba, error } = JSON.parse(value);
      if (error) throw Error(name + ": " + error);
      const row = representative(
        "Images/" + name,
        { width, height, rgba: Buffer.from(rgba, "base64") },
        count,
      );
      if (row) result.push(row);
    }
  } finally {
    child.stdin.end();
    await closed;
  }
  return result;
}
