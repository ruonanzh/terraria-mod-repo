// Maintenance only. Adapted from tmodloader-mod-repo/scripts/export-game-tables.mjs.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { readPaths, vanillaContentDir } from "../.pi/lib/game-paths.ts";
import { assetFrames } from "./asset-frames.mjs";
import { soundRows } from "./sounds.mjs";
import { mechanisms, statues } from "./mechanisms.mjs";
import { terrainNames } from "./terrain-names.mjs";
import { uiTextures, environmentTextures } from "./scene-textures.mjs";

const root = resolve(import.meta.dirname, "..");
const destination = join(root, "docs/game-data");
const read = (name) =>
  readFileSync(join(destination, name), "utf8").replaceAll("\r\n", "\n");
const { gameAssembly, gameDir, gameBuild } = readPaths(root);
if (!gameAssembly || !gameDir)
  throw Error("Configure Terraria in this workspace first.");
const content = vanillaContentDir(gameDir, gameAssembly);

function collect() {
  const dir = mkdtempSync(join(tmpdir(), "terraria-tables-"));
  try {
    const path = join(dir, "tables.json");
    execFileSync(
      "dotnet",
      [
        "run",
        "--project",
        join(import.meta.dirname, "GameTables"),
        "--",
        gameAssembly,
        path,
      ],
      { cwd: dir, stdio: "inherit", windowsHide: true },
    );
    return JSON.parse(readFileSync(path, "utf8"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function tsv(rows) {
  const columns = Object.keys(rows[0]);
  return [
    columns.join("\t"),
    ...rows.map((row) =>
      columns
        .map((k) => String(row[k] ?? "").replace(/[\r\n\t]+/g, " "))
        .join("\t"),
    ),
    "",
  ].join("\n");
}

function renderObjects(objects) {
  const entries = Object.entries(objects);
  const blocks = entries.map(([key, { styles, ...fields }]) => {
    const lines = Object.entries(fields).map(
      ([name, value]) =>
        `    ${JSON.stringify(name)}: ${JSON.stringify(value)},`,
    );
    return [
      `  ${JSON.stringify(key)}: {`,
      ...lines,
      '    "styles": [',
      styles.map((style) => "      " + JSON.stringify(style)).join(",\n"),
      "    ]",
      "  }",
    ].join("\n");
  });
  return "{\n" + blocks.join(",\n") + "\n}\n";
}

const data = collect();
function localized(table) {
  return data[table].map(({ id, key, ...fields }) => {
    const label = (locale) => {
      const name = data[locale][table][id] ?? "";
      return /^(ItemName|NPCName|ProjectileName|BuffName)\./.test(name)
        ? ""
        : name;
    };
    return { id, key, en: label("en"), zh: label("zh"), ...fields };
  });
}
const equipment = [];
const items = localized("items").map(({ accessorySlots, ...item }) => {
  if (
    item.accessory ||
    item.mountType >= 0 ||
    Object.entries(item).some(([k, v]) => k.endsWith("Slot") && v >= 0) ||
    Object.values(accessorySlots).some((slot) => slot >= 0)
  )
    equipment.push({ ...item, ...accessorySlots });
  return item;
});
// Main.UpdateAudio selects these track IDs by ActiveMusicBox style (1.4.6.2).
// New tracks still export without a name until the corresponding box is known.
const boxTracks = [
  1, 2, 3, 6, 4, 5, 7, 8, 10, 9, 12, 11, 13, 14, 15, 16, 17, 18, 19, 20,
  21, 22, 23, 24, 25, 26, 27, 29, 30, 31, 32, 33, 38, 37, 35, 36, 34, 39, 40, 41,
  44, 48, 42, 43, 46, 47, 49, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63,
  64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83,
  84, 85, 86, 87, 88, 89, 90, 91, 93, 96, 95, 94, 97, 98, 92, 99, 101, 100, 104, 103,
];
const boxes = new Map(
  items.filter(i => i.createTile === 139).map(i => [boxTracks[i.placeStyle], i]),
);
const music = data.music.map(({id, key}) => {
  const box = boxes.get(id);
  return { id, key, en: box?.en, zh: box?.zh };
});
const files = new Map(
  readdirSync(join(content, "Images"), { recursive: true })
    .filter((path) => path.endsWith(".xnb"))
    .sort()
    .map((path) => [path.slice(0, -4).replaceAll("\\", "/"), path]),
);
// These two small dictionaries describe alternate textures and search terms.
const links = read("asset-links.tsv");
const frames = await assetFrames(root, content, data, files, links);
const tables = {
  items: tsv(items),
  npcs: tsv(localized("npcs")),
  projectiles: tsv(localized("projectiles")),
  equipment: tsv(equipment),
  mechanisms: tsv(mechanisms(items, data.tileObjects)),
  statues: tsv(statues(items, data.npcs)),
  tracks: tsv(data.tracks),
  buffs: tsv(localized("buffs")),
  music: tsv(music),
  ui: tsv(uiTextures(files)),
  environment: tsv(environmentTextures(files, data.backgrounds)),
  mounts: tsv(data.mounts),
  sounds: tsv(
    soundRows(readdirSync(join(content, "Sounds"), { recursive: true }), data),
  ),
  ...Object.fromEntries(
    Object.entries(terrainNames(data, items)).map(([name, rows]) => [
      name,
      tsv(rows),
    ]),
  ),
  "asset-frames": tsv(frames),
  "asset-links": links,
  "asset-groups": read("asset-groups.tsv"),
};
const manifest = { game: data.game, build: gameBuild, tables: {} };
const check = process.argv.includes("--check");
function publish(name, text) {
  if (check) {
    if (read(name) !== text) throw Error("Out of date: " + name);
  } else writeFileSync(join(destination, name), text);
}
function publishTable(name, text, rows, extension) {
  manifest.tables[name] = {
    rows,
    sha256: createHash("sha256").update(text).digest("hex"),
  };
  if (name !== "asset-links" && name !== "asset-groups")
    publish(name + extension, text);
}
for (const [name, text] of Object.entries(tables))
  publishTable(name, text, text.trimEnd().split("\n").length - 1, ".tsv");
publishTable(
  "tile-objects",
  renderObjects(data.tileObjects),
  Object.keys(data.tileObjects).length,
  ".json",
);
publishTable(
  "terrain-frames",
  JSON.stringify({ ...data.terrainFrames, tracks: data.trackRects }) + "\n",
  ["tiles", "walls", "furniture"].reduce(
    (sum, key) => sum + Object.keys(data.terrainFrames[key]).length,
    data.trackRects.length,
  ),
  ".json",
);
publish("manifest.json", JSON.stringify(manifest, null, 2) + "\n");
console.log(
  data.game,
  check ? "verified" : "exported",
  manifest.build,
  frames.length,
  "representative frames",
);
