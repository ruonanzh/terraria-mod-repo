// node scripts/acceptance/phase2/run.mjs <trusted-tML> <A3-fresh-save/Worlds> <existing-scratch-directory>
// The A3 world must be disposable. Copy only its LabWorld.wld into each new save.
// Requires Node.js 24, the .NET 8 SDK and the matching 2026.10 stable tML build.
import { dotnetToolPathEnv } from "../../../.pi/lib/runtime.ts";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import {
  appendFileSync,
  copyFileSync,
  cpSync,
  mkdtempSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { validate, verified } from "../../../.pi/lib/mod-artifacts.ts";
import { buildTml, prepare, readTmod } from "../../../.pi/lib/tml-build.ts";
import { check, checkChest } from "./check.mjs";
import { fixture } from "./fixture.mjs";
import { hash, trial } from "./trial.mjs";

assert.equal(
  process.argv.length,
  5,
  "Expected loader, A3 Worlds and scratch directories",
);
const [tmlDir, world, scratch] = process.argv
  .slice(2)
  .map((p) => realpathSync.native(resolve(p)));
const root = mkdtempSync(join(scratch, "phase2-"));
console.log(root);
for (const key of [
  "HOME",
  "USERPROFILE",
  "APPDATA",
  "LOCALAPPDATA",
  "DOTNET_CLI_HOME",
  "TEMP",
  "TMP",
  "TMPDIR",
])
  process.env[key] = root;
Object.assign(process.env, dotnetToolPathEnv, {
  DOTNET_CLI_TELEMETRY_OPTOUT: "1",
  DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE: "1",
  UseSharedCompilation: "false",
  MSBUILDDISABLENODEREUSE: "1",
});
writeFileSync(
  join(root, "NuGet.Config"),
  "<configuration><packageSources><clear /></packageSources></configuration>",
);
const original = join(world, "LabWorld.wld"),
  before = hash(original);
const probe = await buildTml({
  tmlDir,
  sourceDir: join(import.meta.dirname, "LabChecks"),
  root: join(root, "probe"),
});

async function beacon(stage, reference, dependency) {
  const ctx = prepare(tmlDir, join(root, stage));
  const src = join(ctx.root, "Beacon");
  cpSync(join(import.meta.dirname, "Beacon"), src, { recursive: true });
  appendFileSync(join(src, "build.txt"), "\n" + reference + "\n");
  if (dependency) {
    const dest = join(ctx.mods, "Coast.tmod");
    copyFileSync(dependency.artifact, dest);
    assert.equal(hash(dest), dependency.artifactHash);
  }
  const run = ctx.run(["-build", src]);
  if (!dependency) {
    await assert.rejects(run, /TML002: Failed to read mod reference Coast/);
    console.log("Rejected", reference);
    return;
  }
  await run;
  const artifact = join(ctx.mods, "Beacon.tmod");
  const meta = readTmod(artifact);
  assert.equal(meta.name, "Beacon");
  return { artifact, ...meta };
}

async function build(cost) {
  const mod = fixture(root, tmlDir, cost);
  const result = await validate(mod);
  assert.equal(result.ok, true, result.text);
  const pkg = await verified(mod);
  assert.equal(pkg.version, probe.version);
  console.log(cost, pkg.artifactHash);
  return pkg;
}
let source = world,
  worldId,
  previous = "";
async function play(phase, cost, packs) {
  const { folder, result: r } = await trial(
    tmlDir,
    join(root, phase),
    source,
    phase,
    cost,
    [probe, ...packs],
  );
  assert.equal(hash(original), before);
  worldId ??= r.chest.world;
  checkChest(r.chest, worldId, previous, cost);
  previous = phase;
  source = folder;
  assert.deepEqual(r.vanilla, [1, 0, 3]);
  assert.equal(r.stack[1] + r.stack[2], 12);
  if (!cost) {
    assert.equal(r.data, null);
    assert.deepEqual(r.stack, [9999, 12, 0, 9999]);
    return;
  }
  const data = r.data;

  if (phase !== "cold") {
    assert.equal(data.edges.length, 2);
    assert.notEqual(...data.edges);
  }
  check(data, cost, phase);
  assert.deepEqual(data.gift, [1, 0, 1]);
  assert.deepEqual(data.names, [
    "Coastal Keepsake",
    "\u6d77\u5cb8\u7eaa\u5ff5\u54c1",
    "Coastal Keepsake",
  ]);
  assert.equal(data.purchases.length, 2);
  for (const [coins, quote, balance, amount] of data.purchases) {
    assert.ok(quote > 0);
    assert.deepEqual([coins, quote + balance, amount], [50, 50, 1]);
  }
  if (phase === "preflight") assert.equal(r.rejected.length, 2);
}

const coast = await build(7);
const required = "modReferences = Coast@1.0",
  weak = "weakReferences = Coast@1.0";
await beacon("no-required", required);
await beacon("no-weak", weak);
const optional = await beacon("optional", weak, coast);
const hard = await beacon("hard", required, coast);
const mismatch = await beacon("mismatch", "modReferences = Coast@2.0", coast);
await play("weak-absent", 0, [optional]);
await play("fresh", 7, [coast, optional]);
await play("cold", 7, [coast, optional]);
await play("removed", 0, []);
const changed = await build(8);
await play("required-present", 8, [changed, hard]);
await play("preflight", 8, [changed, mismatch]);
await play("restored", 0, []);
console.warn(
  "Observed loss: unsplit clay 12 -> 10 after loading under the lower cap. Disabling did not recover it. Pre-split 10 + 2 survived.",
);
console.log("PASS", before);
