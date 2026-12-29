import { readFile } from "node:fs/promises";
import { dotnetToolPathEnv, dotnetPath } from "./runtime.ts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { existsSync, statSync, readdirSync } from "node:fs";
import { readPaths } from "./game-paths.ts";

const run = promisify(execFile);
export async function reader(cwd: string, dotnet?: string) {
  const dir = join(cwd, "tools", "xnb-reader"),
    dll = join(dir, "bin/Release/net8.0/reader.dll");
  if (
    !existsSync(dll) ||
    readdirSync(dir).some(
      (name) =>
        /\.(cs|csproj)$/.test(name) &&
        statSync(join(dir, name)).mtimeMs > statSync(dll).mtimeMs,
    )
  )
    await run(
      dotnet ?? (await dotnetPath(cwd)),
      [
        "build",
        join(dir, "reader.csproj"),
        "-c",
        "Release",
        "-p:NuGetAudit=false",
      ],
      {
        cwd,
        windowsHide: true,
        timeout: 120000,
        env: { ...process.env, ...dotnetToolPathEnv },
      },
    );
  return dll;
}

const slots = {
  headSlot: ["Armor_Head"],
  bodySlot: ["Armor/Armor"],
  legSlot: ["Armor_Legs"],
  wingSlot: ["Wings"],
  backSlot: ["Acc_Back"],
  frontSlot: ["Acc_Front"],
  faceSlot: ["Acc_Face"],
  beardSlot: ["Acc_Beard"],
  neckSlot: ["Acc_Neck"],
  shoeSlot: ["Acc_Shoes"],
  waistSlot: ["Acc_Waist"],
  shieldSlot: ["Acc_Shield"],
  balloonSlot: ["Acc_Balloon"],
  handOnSlot: ["Accessories/Acc_HandsOn", "Acc_HandsOn"],
  handOffSlot: ["Accessories/Acc_HandsOff", "Acc_HandsOff"],
};

export async function addAssetNames(
  cwd: string,
  aliases: Record<string, string[]>,
  keys: Iterable<string>,
) {
  async function lines(table: string) {
    const path = join(cwd, "docs", "game-data", table + ".tsv");
    const text = await readFile(path, "utf8").catch((error) => {
      if (error.code === "ENOENT") return "";
      throw error;
    });
    return text.trimEnd().split(/\r?\n/);
  }
  function link(target: string, source: string) {
    const names = aliases["Images/" + source];
    if (!names) return;
    const list = (aliases["Images/" + target] ??= []);
    for (const name of names) if (!list.includes(name)) list.push(name);
  }
  const bosses = new Set<string>();
  for (const [table, prefix] of Object.entries({
    tiles: "Tiles",
    walls: "Wall",
    buffs: "Buff",
    projectiles: "Projectile",
    npcs: "NPC",
    items: "Item",
  })) {
    const [header, ...rows] = await lines(table);
    const columns = header.split("\t");
    const tile = columns.indexOf("createTile"),
      wall = columns.indexOf("createWall");
    const shoot = columns.indexOf("shoot"),
      ammo = columns.indexOf("useAmmo"),
      buff = columns.indexOf("buffType");
    const boss = columns.indexOf("boss"),
      counted = columns.indexOf("countsAsBoss");
    for (const row of rows) {
      const fields = row.split("\t");
      const [id, key, en, zh] = fields;
      // Negative NPC net IDs are variants, not separate texture IDs.
      if (Number(id) < 0 || !key) continue;
      const asset = "Images/" + prefix + "_" + id;
      const base = aliases[asset]?.slice(1) ?? [];
      aliases[asset] = [
        key,
        en || base.find((name) => !/\p{Script=Han}/u.test(name)),
        zh || base.find((name) => /\p{Script=Han}/u.test(name)),
      ].filter((name): name is string => !!name);
      if (
        prefix === "NPC" &&
        (fields[boss] === "true" || fields[counted] === "true")
      )
        bosses.add("NPC_" + id);
      if (prefix === "Item") {
        if (+fields[tile] >= 0) link("Tiles_" + fields[tile], "Item_" + id);
        if (+fields[wall] > 0) link("Wall_" + fields[wall], "Item_" + id);
        // Pet and summon items can point to a sprite and a separate status icon.
        if (+fields[shoot] > 0 && +fields[ammo] === 0) {
          link("Projectile_" + fields[shoot], "Item_" + id);
          if (+fields[buff] > 0) link("Buff_" + fields[buff], "Item_" + id);
        }
      }
    }
  }

  const [header, ...equipment] = await lines("equipment");
  const columns = header.split("\t");
  const indices = Object.entries(slots).map(
    ([name, textures]) => [columns.indexOf(name), textures] as const,
  );
  for (const row of equipment) {
    const fields = row.split("\t");
    for (const [index, textures] of indices) {
      if (!(+fields[index] > 0)) continue;
      for (const texture of textures)
        link(texture + "_" + fields[index], "Item_" + fields[0]);
    }
  }
  for (const row of (await lines("asset-links")).slice(1)) {
    const [sources, targets] = row.split("\t");
    for (const target of targets.split(" "))
      for (const source of sources.split(" ")) link(target, source);
  }

  const groups = new Map<string, string[]>();
  for (const row of (await lines("asset-groups")).slice(1)) {
    const [prefixes, en, zh = ""] = row.split("\t");
    const labels = [en, ...zh.split("|")].filter(Boolean);
    for (const prefix of prefixes.split(" ")) groups.set(prefix, labels);
  }
  for (const key of keys) {
    const file = key.slice("Images/".length);
    const npc = /^(?:UI\/Bestiary\/NPCs\/)?(NPC_\d+)(?:_Alt_\d+)?$/.exec(file);
    if (npc && npc[1] !== file) link(file, npc[1]);
    if (file.startsWith("ItemFlame_"))
      link(file, file.replace("ItemFlame_", "Item_"));
    if (file.startsWith("Misc/TileOutlines/"))
      link(file, file.slice("Misc/TileOutlines/".length));
    const player = /^Player_\d+_(\d+)$/.exec(file);
    const stem = groups.has(file) ? file : file.replace(/_?\d+(?:_\d+)?$/, "");
    const family = player ? "PlayerPart_" + player[1] : stem;
    const group =
      groups.get(family) ??
      groups.get(file.split("/").slice(0, 2).join("/")) ??
      groups.get(file.split(/[\/_]/)[0]);
    if (group) {
      const names = (aliases[key] ??= [file]);
      const numbered = !names.some((name) => /\p{Script=Han}/u.test(name));
      const number = numbered
        ? file.slice(stem.length).replaceAll("_", " ").trim()
        : "";
      const labels = bosses.has(file)
        ? [...group, ...(groups.get("Boss") ?? [])]
        : group;
      for (const label of labels) {
        if (number) names.push(label + " " + number);
        if (!names.includes(label)) names.push(label);
      }
    }
  }
}

export async function catalog(
  cwd: string,
  assembly: string,
  keys?: Iterable<string>,
) {
  const dotnet = await dotnetPath(cwd);
  const { stdout } = await run(dotnet, [await reader(cwd, dotnet), assembly], {
    windowsHide: true,
    env: { ...process.env, ...dotnetToolPathEnv },
    maxBuffer: 16 * 1024 * 1024,
    timeout: 30000,
  });
  const { table, aliases } = JSON.parse(stdout) as {
    table: string;
    aliases: Record<string, string[]>;
  };
  const dimensions = new Map<string, { width: number; height: number }>();
  for (const row of table.trim().split(/\r?\n/).slice(1)) {
    const [key, w, h] = row.split("\t");
    if (!key || !(+w > 0 && +h > 0))
      throw Error("INVALID_DIMENSIONS: Verify game files.");
    dimensions.set(key.replaceAll("\\", "/"), { width: +w, height: +h });
  }
  if (!dimensions.size) throw Error("EMPTY_DIMENSIONS: Verify game files.");
  await addAssetNames(cwd, aliases, keys ?? dimensions.keys());
  return { dimensions, aliases };
}
export async function readDimensions(cwd: string) {
  const { gameAssembly } = readPaths(cwd);
  if (!gameAssembly) throw Error("MISSING_GAME: Configure the game path.");
  return (await catalog(cwd, gameAssembly)).dimensions;
}
