import { dotnetToolPathEnv } from "../../.pi/lib/runtime.ts";
import assert from "node:assert/strict";
import { join, resolve, dirname, basename } from "node:path";
import {
  appendFileSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import {
  validate,
  verified,
  sha,
  treeHash,
} from "../../.pi/lib/mod-artifacts.ts";
import { install } from "../../.pi/lib/mod-installation.ts";
import { readTmod } from "../../.pi/lib/tml-build.ts";

const [loader, exe, output] = process.argv.slice(2);
assert.ok(
  loader && exe && output,
  "Expected tML directory, Terraria.exe and scratch directory",
);
const root = mkdtempSync(join(resolve(output), "Coexistence – test "));
console.log(root);
const save = join(root, "save");
const packRoot = join(save, "ResourcePacks");
const tmlRoot = join(save, "tModLoader", "Mods");
const gameAssembly = join(root, "vanilla", "Terraria.exe");
const tmlDir = resolve(loader);
const paths = {
  gameDir: dirname(gameAssembly),
  gameAssembly,
  packRoot,
  tmlRoot,
  tmlDir,
  tmlAssembly: join(tmlDir, "tModLoader.dll"),
};
const state = join(root, ".gamer-agent.local.json");
const events = join(root, "events.jsonl");
const pack = join(root, "your_mods", "Players");
const code = join(root, "your_mods", "Worlds");
const manifest = join(pack, "pack", "pack.json");
const src = join(code, "src", "EarthToClay");
const cs = join(src, "EarthToClay.cs");
const packTarget = join(packRoot, "Players");
const oldTarget = join(tmlRoot, "EarthToClay.tmod");
const newTarget = join(tmlRoot, "ClayEight.tmod");
const receipt = (mod) => join(mod, ".pi-mod.json");
const read = (file) => readFileSync(file, "utf8");
const write = (file, data) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
};
const record = (stage, details) => {
  appendFileSync(events, JSON.stringify({ stage, ...details }) + "\n");
  console.log(stage);
};
Object.assign(process.env, dotnetToolPathEnv);
for (const v of ["TEMP", "TMP", "TMPDIR", "DOTNET_CLI_HOME"]) {
  process.env[v] = join(root, "temp");
  mkdirSync(process.env[v], { recursive: true });
}
mkdirSync(paths.gameDir);
copyFileSync(resolve(exe), gameAssembly);
write(state, JSON.stringify(paths));
for (const [mod, example] of [
  [pack, "resource_pack"],
  [code, "clay_recipe"],
]) {
  cpSync(
    join(import.meta.dirname, "../../reference/example_mod", example),
    mod,
    { recursive: true },
  );
}
mkdirSync(packRoot, { recursive: true });
write(join(tmlRoot, "enabled.json"), '["Unrelated"]');
const protectedPaths = [
  "Players",
  "Worlds",
  "tModLoader/Players",
  "tModLoader/Worlds",
  "workshop",
];
for (const path of protectedPaths) write(join(save, path, "original"), path);
const guards = () => [
  ...protectedPaths.map((p) => treeHash(join(save, p))),
  sha(join(tmlRoot, "enabled.json")),
  sha(gameAssembly),
  sha(paths.tmlAssembly),
];
const baseline = guards();
const snapshot = () => {
  assert.deepEqual(guards(), baseline);
  return [pack, code].map((mod, i) => ({
    target: treeHash(i ? tmlRoot : packRoot),
    receipt: existsSync(receipt(mod)) ? sha(receipt(mod)) : null,
  }));
};
record("start", {
  paths,
  baseline,
  platform: process.platform,
  node: process.version,
  before: snapshot(),
});

async function check(mod, label, expected = true) {
  const before = snapshot();
  const result = await validate(mod);
  const after = snapshot();
  record(label, { before, after, result });
  assert.deepEqual(after, before);
  assert.equal(result.ok, expected, result.text);
  if (expected) return verified(mod);
  await assert.rejects(verified(mod));
}

async function action(mod, label, op = "install", failure) {
  const before = snapshot();
  const options = { save };
  if (failure === "rollback")
    options.beforeReceipt = () => {
      throw Error("receipt injection");
    };
  let error = "";
  try {
    assert.ok((await install(mod, op, options)).ok);
  } catch (e) {
    error = String(e);
  }
  const after = snapshot();
  record(label, { op, mod: basename(mod), before, after, error });
  if (failure) {
    assert.match(error, failure === "rollback" ? /receipt injection/ : failure);
    assert.deepEqual(after, before);
    return;
  }
  assert.equal(error, "");
  const other = mod === pack ? 1 : 0;
  assert.deepEqual(after[other], before[other]);
  assert.equal(existsSync(receipt(mod)), op === "install");
  if (op === "install") {
    const target = await verified(mod);
    const meta = JSON.parse(read(receipt(mod)));
    assert.equal(meta.hash, target.artifactHash);
    if (mod === pack) {
      assert.equal(meta.installedDir, "Players");
      assert.equal(treeHash(packTarget), meta.hash);
    } else {
      const file = join(tmlRoot, target.name + ".tmod");
      assert.equal(meta.installedDir, basename(file));
      assert.equal(sha(file), meta.hash);
      assert.equal(readTmod(file).name, target.name);
    }
  }
}
const reject = (mod, label, reason) => action(mod, label, "install", reason);
for (const mod of [pack, code]) {
  await action(
    mod,
    "uninstalled " + basename(mod),
    "uninstall",
    /No installation receipt/,
  );
  await reject(mod, "no validation " + basename(mod), /ENOENT/);
}
const initialManifest = read(manifest);
write(manifest, "{");
await check(pack, "broken manifest", false);
write(manifest, initialManifest);
await check(pack, "pack initial");
write(join(packTarget, "external"), "existing");
await reject(pack, "pack occupied", /occupied/);
renameSync(packTarget, join(root, "external-pack"));
await action(pack, "pack install");
const seven = await check(code, "seven build");
copyFileSync(seven.artifact, join(tmlRoot, "Foreign.tmod"));
await reject(code, "same internal name", /Internal name taken/);
unlinkSync(join(tmlRoot, "Foreign.tmod"));
await action(code, "seven install");

for (const [mod, file, field] of [
  [pack, manifest, "gameBuild"],
  [code, cs, "tmlBuild"],
]) {
  const prefix = basename(mod);
  const text = read(file);
  write(file, text + " ");
  await reject(mod, prefix + " stale input", /changed input/);
  write(file, text);
  write(state, JSON.stringify({ ...paths, [field]: "different" }));
  await reject(mod, prefix + " changed build", /Build changed/);
  write(state, JSON.stringify(paths));
}
write(
  manifest,
  JSON.stringify({ ...JSON.parse(initialManifest), Name: "New title" }),
);
await check(pack, "pack display name");
const changedManifest = read(manifest);
write(manifest, initialManifest);
await reject(pack, "swapped pack", /changed input/);
write(manifest, changedManifest);
await reject(pack, "pack rollback", "rollback");
await action(pack, "pack rename");
assert.equal(JSON.parse(read(join(packTarget, "pack.json"))).Name, "New title");

const build = join(src, "build.txt");
write(
  build,
  read(build).replace(/^displayName = .*/m, "displayName = New clay"),
);
const renamed = await check(code, "tml display name");
assert.equal(renamed.name, seven.name);
assert.notEqual(renamed.artifactHash, seven.artifactHash);
await action(code, "tml rename");
await action(pack, "pack reinstall");
assert.ok(read(cs).includes("DirtBlock, 7"));
write(cs, read(cs).replace("DirtBlock, 7", "DirtBlock, 8"));
const eight = await check(code, "eight build");
const bytes = readFileSync(eight.artifact);
copyFileSync(seven.artifact, eight.artifact);
await reject(code, "old tmod", /Artifact changed/);
write(eight.artifact, bytes);
await reject(code, "eight rollback", "rollback");
await action(code, "eight install");

const renamedSrc = join(code, "src", "ClayEight");
const changedCs = join(renamedSrc, basename(cs));
renameSync(src, renamedSrc);
const valid = read(changedCs).replaceAll("EarthToClay", "ClayEight");
write(changedCs, valid + "\n#error expectedBuildFailure\n");
const originalHash = sha(oldTarget);
await check(code, "broken internal rename", false);
await reject(code, "no fallback after failure", /changed input/);
assert.equal(sha(oldTarget), originalHash);
write(changedCs, valid);
await check(code, "internal rename");
await reject(code, "internal rename rollback", "rollback");
assert.equal(sha(oldTarget), originalHash);
assert.ok(!existsSync(newTarget));
await action(code, "internal rename success");
assert.ok(!existsSync(oldTarget));
assert.deepEqual(readdirSync(tmlRoot).sort(), [
  "ClayEight.tmod",
  "enabled.json",
]);

for (const [mod, file] of [
  [pack, join(packTarget, "pack.json")],
  [code, newTarget],
]) {
  const prefix = basename(mod);
  const original = readFileSync(file);
  appendFileSync(file, "external");
  await action(
    mod,
    prefix + " external edit",
    "uninstall",
    /Installed copy changed/,
  );
  write(file, original);
  const r = receipt(mod),
    prior = read(r);
  unlinkSync(r);
  await action(
    mod,
    prefix + " missing receipt",
    "uninstall",
    /No installation receipt/,
  );
  write(r, prior);
  await action(mod, prefix + " uninstall rollback", "uninstall", "rollback");
  await action(mod, prefix + " uninstall", "uninstall");
  assert.ok(!existsSync(mod === pack ? packTarget : newTarget));
  write(file, "replacement");
  await action(mod, prefix + " repeat", "uninstall", /No installation receipt/);
  assert.equal(read(file), "replacement");
  if (mod === pack) {
    renameSync(packTarget, join(root, "replacement-pack"));
    assert.equal(readTmod(newTarget).name, "ClayEight");
    await action(pack, "restore pack");
  } else {
    unlinkSync(file);
    assert.equal(read(join(packTarget, "pack.json")), changedManifest);
  }
}
await action(pack, "final pack uninstall", "uninstall");
assert.deepEqual(readdirSync(packRoot), []);
assert.deepEqual(readdirSync(tmlRoot), ["enabled.json"]);
record("PASS", { after: snapshot(), guards: guards() });
