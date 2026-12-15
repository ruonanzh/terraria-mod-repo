import assert from "node:assert/strict";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { validate, verified } from "../../.pi/lib/mod-artifacts.ts";
import { exercise } from "../../tools/headless-test/run.ts";

const [loader, output] = process.argv.slice(2);
assert.ok(loader && output, "Expected tML directory and scratch directory");
const tmlDir = resolve(loader),
  root = mkdtempSync(join(resolve(output), "accept-"));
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
assert.ok(original.includes(".Register();"));
for (const stage of ["registered", "missing", "restored", "world"]) {
  writeFileSync(
    source,
    stage === "missing" ? original.replace(".Register();", ";") : original,
  );
  const result = await validate(mod);
  assert.equal(result.ok, true, result.text);
  const target = await verified(mod);
  const trial = exercise(
    target,
    stage === "world" ? "world" : "recipe",
    7,
    join(root, stage),
  );
  if (stage === "missing") await assert.rejects(trial, /missing clay recipe/);
  else await trial;
  console.log("PASS", stage, target.artifactHash);
}
