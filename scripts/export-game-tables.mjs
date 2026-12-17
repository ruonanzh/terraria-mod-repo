import { buildTml, prepare } from "../.pi/lib/tml-build.ts";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  rmSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  realpathSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
export async function collect(tmlDir, root) {
  const src = join(import.meta.dirname, "GameTables");
  const probe = await buildTml({
    tmlDir,
    sourceDir: src,
    root: join(root, "build"),
  });
  const ctx = prepare(tmlDir, join(root, "read"));
  copyFileSync(probe.artifact, join(ctx.mods, "GameTables.tmod"));
  writeFileSync(join(ctx.mods, "enabled.json"), '["GameTables"]');
  ctx.env.TERRA_TABLE_ROOT = ctx.save;
  await ctx.run(["-modpath", ctx.mods, "-ip", "127.0.0.1", "-noupnp"]);
  return {
    ...JSON.parse(readFileSync(join(ctx.save, "tables.json"), "utf8")),
    loader: probe.version,
  };
}

const destination = resolve(import.meta.dirname, "../docs/game-data");
const digest = (content) => createHash("sha256").update(content).digest("hex");

function tsv(rows) {
  assert.ok(rows.length, "Empty table");
  const keys = Object.keys(rows[0]);
  assert.equal(
    new Set(rows.map((row) => row.id)).size,
    rows.length,
    "Duplicate ID",
  );
  const lines = rows.map((row) =>
    keys
      .map((k) => {
        const value = row[k];
        assert.ok(
          ["number", "string", "boolean"].includes(typeof value),
          "Missing or invalid " + k,
        );
        return String(value).replace(/[\r\n\t]+/g, " ");
      })
      .join("\t"),
  );
  return [keys.join("\t"), ...lines, ""].join("\n");
}

export function renderTables(data) {
  const { game, loader, tiles, walls, recipes, groups } = data;
  assert.ok(
    game && loader && data.items?.length && recipes?.length,
    "Incomplete game export",
  );
  function localized(table) {
    return data[table].map(({ id, key, ...stats }) => {
      const name = (locale) => {
        const value = data[locale][table][id] ?? "";
        return /^(ItemName|NPCName|ProjectileName|BuffName)\./.test(value)
          ? ""
          : value;
      };
      return { id, key, en: name("en"), zh: name("zh"), ...stats };
    });
  }
  const items = localized("items"),
    npcs = localized("npcs");
  const byId = (rows) => new Map(rows.map((row) => [row.id, row]));
  const itemById = byId(items),
    tileById = byId(tiles),
    groupById = byId(groups);
  function lookup(index, id) {
    assert.ok(index.has(id), "Missing reference " + id);
    return id + ":" + index.get(id).key;
  }
  const itemKey = (id) => lookup(itemById, id);
  const tables = {
    items,
    equipment: items.filter(
      (i) =>
        i.accessory ||
        i.headSlot >= 0 ||
        i.bodySlot >= 0 ||
        i.legSlot >= 0 ||
        i.mountType >= 0,
    ),
    foods: items.filter((i) => i.food),
    npcs,
    enemies: npcs.filter((n) => !n.friendly && !n.critter),
    bosses: npcs.filter((n) => n.boss || n.countsAsBoss),
    projectiles: localized("projectiles"),
    buffs: localized("buffs"),
    tiles,
    walls,
    "recipe-groups": groups.map((g) => ({
      id: g.id,
      key: g.key,
      representative: itemKey(g.representative),
      members: g.members.map(itemKey).join("|"),
    })),
    recipes: recipes.map((r) => {
      const { key, en, zh } = itemById.get(r.output);
      assert.ok(
        r.quantity > 0 && r.ingredients.length,
        "Missing output or ingredients",
      );
      return {
        id: r.id,
        output: r.output,
        key,
        en,
        zh,
        quantity: r.quantity,
        ingredients: r.ingredients
          .map((i) => {
            assert.ok(i.quantity > 0);
            return itemKey(i.id) + "*" + i.quantity;
          })
          .join("|"),
        stations: r.stations.map((id) => lookup(tileById, id)).join("|"),
        groups: r.groups.map((id) => lookup(groupById, id)).join("|"),
        conditions: r.conditions.join("|"),
        disabled: r.disabled,
        decraftDisabled: r.decraftDisabled,
      };
    }),
  };
  const files = new Map();
  const manifest = { game, loader, tables: {} };
  for (const [name, rows] of Object.entries(tables)) {
    const text = tsv(rows);
    files.set(name + ".tsv", text);
    manifest.tables[name] = { rows: rows.length, sha256: digest(text) };
  }
  files.set("manifest.json", JSON.stringify(manifest, null, 2) + "\n");
  return files;
}

if (import.meta.main) {
  const [path, option, ...extra] = process.argv.slice(2);
  assert.ok(
    path &&
      !path.startsWith("-") &&
      !extra.length &&
      (!option || option === "--check"),
    "Usage: node scripts/export-game-tables.mjs <tModLoader directory> [--check]",
  );
  const tmlDir = resolve(path);
  assert.ok(
    existsSync(join(tmlDir, "tModLoader.dll")),
    "Expected a tModLoader directory",
  );
  const root = realpathSync(mkdtempSync(join(tmpdir(), "game-tables-")));
  try {
    const data = await collect(tmlDir, root);
    const files = renderTables(data);
    const changes = [...files].filter(([file, text]) => {
      const target = join(destination, file);
      return (
        !existsSync(target) ||
        readFileSync(target, "utf8").replaceAll("\r\n", "\n") !== text
      );
    });
    console.log("Terraria", data.game, "tModLoader", data.loader);
    if (option === "--check") {
      assert.equal(
        changes.length,
        0,
        "Outdated tables: " + changes.map(([name]) => name).join(", "),
      );
    } else {
      mkdirSync(destination, { recursive: true });
      for (const [file, text] of changes)
        writeFileSync(join(destination, file), text);
    }
    console.log("PASS", files.size, "files,", changes.length, "changed");
  } catch (error) {
    for (const phase of ["build", "read"]) {
      const log = join(root, phase, "out.log");
      if (existsSync(log))
        console.error(readFileSync(log, "utf8").slice(-1600));
    }
    throw error;
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
}
