import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { validate, verified } from "../../.pi/lib/mod-artifacts.ts";
import { buildTml, prepare, readTmod } from "../../.pi/lib/tml-build.ts";

const [loader, output, seven, eight] = process.argv.slice(2);
assert.ok(loader && output, "Expected tML directory and scratch directory");
const tmlDir = resolve(loader),
  root = realpathSync.native(mkdtempSync(join(resolve(output), "craft-")));
console.log(root);
const mod = join(root, "your_mods", "clay_recipe");
mkdirSync(mod, { recursive: true });
cpSync(
  join(import.meta.dirname, "../../reference/example_mod/clay_recipe"),
  mod,
  { recursive: true },
);
writeFileSync(
  join(root, ".gamer-agent.local.json"),
  JSON.stringify({ tmlDir, tmlAssembly: join(tmlDir, "tModLoader.dll") }),
);
const source = join(mod, "src", "EarthToClay", "EarthToClay.cs");
const original = readFileSync(source, "utf8");
assert.ok(original.includes("ItemID.DirtBlock, 7"));
const probe = await buildTml({
  tmlDir,
  sourceDir: join(import.meta.dirname, "tml-craft", "LabCraft"),
  root: join(root, "probe"),
});
const sha = (path) =>
  createHash("sha256").update(readFileSync(path)).digest("hex");
for (const [phase, cost] of [
  ["control", 0],
  ["seven", 7],
  ["eight", 8],
  ["removed", 0],
]) {
  const ctx = prepare(tmlDir, join(root, phase)),
    run = randomUUID();
  const enabled = [];
  const supplied = cost === 7 ? seven : eight;
  if (supplied && cost) {
    const meta = readTmod(supplied);
    assert.equal(meta.version, probe.version);
    assert.match(meta.name, /^[A-Za-z_][A-Za-z0-9_]*$/);
    add(meta.name, supplied, sha(supplied));
  }
  function add(name, path, hash) {
    const dest = join(ctx.mods, name + ".tmod");
    cpSync(path, dest);
    assert.equal(sha(dest), hash);
    enabled.push(name);
  }
  add("LabCraft", probe.artifact, sha(probe.artifact));
  if (cost && !supplied) {
    writeFileSync(
      source,
      original.replace("ItemID.DirtBlock, 7", "ItemID.DirtBlock, " + cost),
    );
    const result = await validate(mod);
    assert.equal(result.ok, true, result.text);
    const target = await verified(mod);
    assert.equal(target.version, probe.version);
    add(target.name, target.artifact, target.artifactHash);
  }
  writeFileSync(join(ctx.mods, "enabled.json"), JSON.stringify(enabled));
  Object.assign(ctx.env, {
    TERRA_PROBE_RUN: run,
    TERRA_PROBE_ROOT: ctx.save,
    TERRA_CRAFT_TARGET: enabled.find((n) => n !== "LabCraft") ?? "EarthToClay",
  });
  writeFileSync(
    join(ctx.root, "packages.json"),
    JSON.stringify(
      enabled.map((name) => ({
        name,
        hash: sha(join(ctx.mods, name + ".tmod")),
      })),
    ),
  );
  await ctx.run(["-modpath", ctx.mods, "-ip", "127.0.0.1", "-noupnp"]);
  const result = JSON.parse(readFileSync(join(ctx.save, "craft.json"), "utf8"));
  assert.equal(result.run, run);
  assert.deepEqual(result.loaded.sort(), [...enabled, "ModLoader"].sort());
  assert.deepEqual(
    result.cases.map((c) => c.input),
    [6, 7, 8],
  );
  for (const { input, available, before, after } of result.cases) {
    const crafted = cost > 0 && input >= cost;
    assert.deepEqual(before, [input, 0]);
    assert.equal(available, crafted ? 1 : 0);
    assert.deepEqual(after, crafted ? [input - cost, 1] : before);
  }
  console.log(phase, JSON.stringify(result.cases));
}
