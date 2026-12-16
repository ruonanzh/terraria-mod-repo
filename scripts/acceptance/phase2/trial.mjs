import { bodyDigest } from "./check.mjs";
import { prepare, readTmod } from "../../../.pi/lib/tml-build.ts";
import { copyFileSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

export const hash = (path) =>
  createHash("sha256").update(readFileSync(path)).digest("hex");
export async function trial(tmlDir, root, world, phase, cost, packages) {
  const ctx = prepare(tmlDir, root);
  const ids = {};
  for (const pkg of packages) {
    const { name, version } = readTmod(pkg.artifact);
    assert.match(name, /^[A-Za-z]+$/);
    assert.equal(version, pkg.version);
    const dest = join(ctx.mods, name + ".tmod");
    copyFileSync(pkg.artifact, dest);
    ids[name] = hash(dest);
    assert.equal(ids[name], pkg.artifactHash ?? hash(pkg.artifact));
  }
  assert.ok(ids.LabChecks);
  const enabled = Object.keys(ids).filter(
    (n) => phase !== "preflight" || n !== "Beacon",
  );
  writeFileSync(join(ctx.mods, "enabled.json"), JSON.stringify(enabled));
  writeFileSync(join(root, "packages.json"), JSON.stringify(ids));
  const folder = join(ctx.save, "Worlds");
  mkdirSync(folder);
  for (const ext of phase === "weak-absent" ? ["wld"] : ["wld", "twld"]) {
    const file = "LabWorld." + ext;
    copyFileSync(join(world, file), join(folder, file));
    assert.equal(hash(join(world, file)), hash(join(folder, file)));
  }
  Object.assign(ctx.env, {
    LAB_SAVE: ctx.save,
    LAB_PHASE: phase,
    LAB_COST: String(cost),
  });
  await ctx.run([
    "-modpath",
    ctx.mods,
    "-ip",
    "127.0.0.1",
    "-noupnp",
    "-world",
    join(folder, "LabWorld.wld"),
  ]);
  const log = readFileSync(
    join(ctx.cwd, "tModLoader-Logs", "server.log"),
    "utf8",
  );
  for (const line of [
    "Saves Are Located At: " + ctx.save,
    "Workshop Folder Directory: " + ctx.workshop,
    "+" + packages[0].version + "|",
  ])
    assert.ok(log.includes(line), line);
  const result = JSON.parse(
    readFileSync(join(ctx.save, "checks.json"), "utf8"),
  );
  assert.deepEqual(result.loaded.sort(), [...enabled, "ModLoader"].sort());
  if (cost) assert.equal(result.data.body, bodyDigest(cost));
  console.log(phase, JSON.stringify(result));
  return { folder, result };
}
