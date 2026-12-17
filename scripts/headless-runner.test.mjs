import { execFileSync } from "node:child_process";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { checkRecipe, checkEvent, listeners } from "../tools/headless-test/run.ts";
import { managed, prepare } from "../.pi/lib/tml-build.ts";

test("world probe reports the exact numeric loopback listener", async (t) => {
  const server = createServer();
  t.after(() => server.close());
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  assert.deepEqual(listeners(process.pid, port), ["127.0.0.1:" + port]);
});

const expected = { run: "fresh", name: "LabClay", count: 7 };
const hit = {
  owner: "LabClay",
  active: true,
  product: 133,
  quantity: 1,
  ingredients: [{ type: 2, count: 7 }],
  tiles: [],
  conditions: 0,
  groups: [],
};
const receipt = {
  run: "fresh",
  loaded: ["LabClay", "LabObserver", "ModLoader"],
  dedicated: true,
  hits: [hit],
  clay: 133,
  dirt: 2,
};
test("recipe requires a fresh receipt and exactly one matching recipe", () => {
  checkRecipe(receipt, expected);
  for (const bad of [
    { run: "old" },
    { hits: [] },
    { hits: [hit, hit] },
    { loaded: [] },
    { hits: [{ ...hit, conditions: 1 }] },
  ])
    assert.throws(() => checkRecipe({ ...receipt, ...bad }, expected));
  for (const count of [undefined, 0, 8])
    assert.throws(() => checkRecipe(receipt, { ...expected, count }));
});
test("a custom recipe requires a nonempty exact list of observed records", () => {
  const other = { ...hit, product: 50, quantity: 2 };
  const assertion = { run: receipt.run, name: hit.owner, count: [other] };
  checkRecipe({ ...receipt, hits: [other] }, assertion);
  assert.throws(() => checkRecipe(receipt, assertion));
  assert.throws(() =>
    checkRecipe({ ...receipt, hits: [] }, { ...assertion, count: [] }),
  );
});
test("stale world event cannot acknowledge a command", () => {
  assert.throws(() =>
    checkEvent({ run: "old" }, "fresh", 0, "observe", "world", "LabClay"),
  );
});
test("timeout stops only owned child and waits for close", async () => {
  let child;
  await assert.rejects(
    managed(
      process.execPath,
      ["-e", "setInterval(()=>{},1000)"],
      {},
      100,
      (p) => {
        child = p;
      },
    ),
    /timeout/,
  );
  assert.ok(child.exitCode !== null || child.signalCode !== null);
});

import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { validate, verified } from "../.pi/lib/mod-artifacts.ts";

test("isolated loader protects the user PATH and sets the macOS native library path", (t) => {
  const root = mkdtempSync(join(tmpdir(), "loader environment "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const tmlDir = join(root, "install");
  const libraries = join("Libraries", "Native", "OSX");
  mkdirSync(join(tmlDir, libraries), { recursive: true });
  mkdirSync(join(tmlDir, "Content"));
  for (const name of [
    "tModLoader.dll",
    "tModLoader.deps.json",
    "tModLoader.runtimeconfig.json",
    "tMLMod.targets",
  ])
    writeFileSync(join(tmlDir, name), "fixture");
  const isolated = prepare(tmlDir, join(root, "run"));
  const received = execFileSync(process.execPath, [
    "-p", "process.env.DOTNET_ADD_GLOBAL_TOOLS_TO_PATH",
  ], { env: isolated.env, encoding: "utf8", windowsHide: true });
  assert.equal(received.trim(), "false");
  assert.equal(
    isolated.env.DYLD_LIBRARY_PATH,
    process.platform === "darwin" ? join(isolated.cwd, libraries) : undefined,
  );
});

test("the host and the headless runner can use aliases of the same workspace", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "runner alias "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const dir = join(cwd, "your_mods", "probe");
  const exe = join(cwd, "Terraria.exe");
  writeFileSync(exe, "fixture");
  writeFileSync(
    join(cwd, ".gamer-agent.local.json"),
    JSON.stringify({ gameAssembly: exe }),
  );
  cpSync("reference/example_mod/resource_pack", dir, { recursive: true });
  let alias = realpathSync.native(dir);
  if (alias === dir && process.platform === "win32")
    alias = join(cwd, "your_mods", "PROBE");
  assert.equal((await validate(dir)).ok, true);
  assert.equal((await verified(alias)).name, "probe");
  assert.equal((await validate(alias)).ok, true);
  assert.equal((await verified(dir)).name, "probe");
  writeFileSync(join(dir, "pack", "pack.json"), "{}");
  await assert.rejects(verified(alias), /changed input/);
});
