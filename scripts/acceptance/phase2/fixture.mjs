import { cpSync, writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { encodePng } from "../../../.pi/lib/art-png.ts";
import { sleeve } from "./check.mjs";

export function fixture(root, tmlDir, cost) {
  const project = join(root, "your_mods", "coast"),
    dir = join(project, "src", "Coast");
  mkdirSync(dir, { recursive: true });
  cpSync(join(import.meta.dirname, "Coast"), dir, { recursive: true });
  writeFileSync(
    join(root, ".gamer-agent.local.json"),
    JSON.stringify({ tmlDir, tmlAssembly: join(tmlDir, "tModLoader.dll") }),
  );
  const chinese = readFileSync(join(dir, "Localization", "en-US.hjson"), "utf8")
    .replace("Coastal Keepsake", "\u6d77\u5cb8\u7eaa\u5ff5\u54c1")
    .replace("A memory of the tide", "\u6f6e\u6c34\u7684\u8bb0\u5fc6")
    .replace("Keepsake {0}", "\u7eaa\u5ff5\u54c1 {0}");
  writeFileSync(join(dir, "Localization", "zh-Hans.hjson"), chinese);
  const source = join(dir, "Coast.cs");
  writeFileSync(
    source,
    readFileSync(source, "utf8").replace("Cost = 7", "Cost = " + cost),
  );
  function png(name, width, height, rgba) {
    writeFileSync(join(dir, name + ".png"), encodePng({ width, height, rgba }));
  }
  png("Keepsake_Body", 360, 224, sleeve(cost === 8));
  for (const [name, w, h] of [
    ["Keepsake", 20, 20],
    ["Brick", 20, 20],
    ["Bench", 20, 20],
    ["SeaBrick", 288, 270],
    ["SeaBench", 72, 36],
  ]) {
    const bytes = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (w > 20 && (x % 18 >= 16 || y % 18 >= 16)) continue;
        const color =
          name === "SeaBench" ? (x < 36 ? 0xf4bc62ff : 0xde944aff) : 0x248996ff;
        bytes.writeUInt32BE(
          x % 18 < 2 || y % 18 < 2 ? 0x134754ff : color,
          (y * w + x) * 4,
        );
      }
    png(name, w, h, bytes);
  }
  return project;
}
