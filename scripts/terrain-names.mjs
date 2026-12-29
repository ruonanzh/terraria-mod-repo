import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function rules(file, columns) {
  const [header, ...lines] = readFileSync(
    new URL(file, import.meta.url),
    "utf8",
  )
    .trimEnd()
    .split(/\r?\n/);
  assert.equal(header, columns.join("\t"));
  return lines.map((line) => {
    const cells = line.split("\t");
    assert.ok(cells.length === columns.length && cells.every(Boolean), line);
    return cells;
  });
}

const legend = new Map(rules("map-legend.tsv", ["key", "resource"]));
const overrides = new Map(
  rules("name-overrides.tsv", ["type", "key", "en", "zh"]).map(
    ([type, key, en, zh]) => [type + ":" + key, { en, zh }],
  ),
);

function placements(items, field) {
  const groups = new Map();
  for (const { en, zh, [field]: id } of items) {
    if (id < 0 || !en || !zh) continue;
    if (!groups.has(id)) groups.set(id, new Map());
    groups.get(id).set(en + "\t" + zh, { en, zh });
  }
  return groups;
}

// BuildMapAtlas skips dedicated servers. Resolve its single-name entries
// against the active build's language resources instead of running a client.
export function terrainNames(data, items) {
  const resources = new Map(
    items.map(({ key, en, zh }) => ["ItemName." + key, { en, zh }]),
  );
  for (const [key, en] of Object.entries(data.en.map)) {
    resources.set(key, { en, zh: data.zh.map[key] });
  }
  const tiles = placements(items, "createTile");
  const walls = placements(items, "createWall");
  const wallIds = new Map(data.walls.map((row) => [row.key, row.id]));
  const aliases = new Map([
    ["MudUnsafe", "MudWallEcho"],
    ["CaveUnsafe", "Cave1Echo"],
    ["CaveWall", "CaveWall1Echo"],
  ]);
  function resolve(type, { id, key, ...stats }, groups) {
    const explicit = overrides.get(type + ":" + key);
    const resource = type === "tile" && legend.get(key);
    const candidates = groups.get(id);
    // Prefer the placed ore's item label to a short map label such as "Gold".
    const placed =
      candidates?.size === 1 ? candidates.values().next().value : undefined;
    let name = explicit;
    if (!name && resource && !placed?.en.endsWith(" Ore"))
      name = resources.get(resource);
    else if (!name && placed) name = placed;
    else if (
      !name &&
      type === "wall" &&
      !candidates &&
      (!stats.housing || key === "DesertFossil")
    ) {
      const base = key.replace("Unsafe", "");
      const target =
        aliases.get(key) ??
        (base !== key && wallIds.has(base) ? base : base + "Echo");
      const related = walls.get(wallIds.get(target));
      if (related?.size === 1) {
        const { en, zh } = related.values().next().value;
        name = { en: "Natural " + en, zh: "\u5929\u7136" + zh };
      }
    }
    return { id, key, en: name?.en ?? "", zh: name?.zh ?? "", ...stats };
  }
  const result = {
    tiles: data.tiles.map((row) => resolve("tile", row, tiles)),
    walls: data.walls.map((row) => resolve("wall", row, walls)),
  };
  return result;
}
