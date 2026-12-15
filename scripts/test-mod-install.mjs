import { test } from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  existsSync,
} from "node:fs";
import { validate, verified, toolFailure } from "../.pi/lib/mod-artifacts.ts";
import { install } from "../.pi/lib/mod-installation.ts";
test("system faults retain the underlying error code", () => {
  for (const code of ["ETIMEDOUT", "EACCES"])
    assert.throws(
      () =>
        toolFailure(
          new Error("wrapped", {
            cause: Object.assign(Error("fault"), { code }),
          }),
        ),
      /TOOL_FAILURE/,
    );
});
test("pack validation and transaction boundaries", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "Pack – test "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const mod = join(cwd, "your_mods", "my_pack"),
    save = join(cwd, "save"),
    packRoot = join(save, "ResourcePacks");
  cpSync(resolve("reference/example_mod/resource_pack"), mod, {
    recursive: true,
  });
  const file = join(mod, "pack/pack.json"),
    target = join(packRoot, "my_pack/pack.json");
  const state = {
    packRoot,
    gameDir: cwd,
    gameAssembly: join(cwd, "Terraria.exe"),
  };
  writeFileSync(state.gameAssembly, "test");
  writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify(state));
  const first = readFileSync(file, "utf8");
  writeFileSync(join(cwd, ".gamer-agent.local.json"), "{}");
  assert.match((await validate(mod)).text, /^PARTIAL/);
  writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify(state));
  assert.equal((await validate(mod)).ok, true);
  mkdirSync(join(cwd, "moved"));
  writeFileSync(join(cwd, "moved", "Terraria.exe"), "second build");
  writeFileSync(
    join(cwd, ".gamer-agent.local.json"),
    JSON.stringify({ ...state, gameDir: join(cwd, "moved") }),
  );
  await assert.rejects(verified(mod));
  assert.match((await validate(mod)).text, /^PARTIAL/);
  writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify(state));
  assert.equal((await validate(mod)).ok, true);
  writeFileSync(state.gameAssembly, "upgrade");
  await assert.rejects(verified(mod));
  assert.equal((await validate(mod)).ok, true);
  writeFileSync(join(cwd, ".gamer-agent.local.json"), "{");
  await assert.rejects(validate(mod));
  writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify(state));
  await assert.rejects(verified(mod));
  const run = (action = "install", fail = false) =>
    install(mod, action, {
      save,
      beforeReceipt: () => {
        if (fail) throw Error("injected");
      },
    });
  await assert.rejects(verified(mod));
  assert.equal((await validate(mod)).ok, true);
  await run();
  assert.equal(readFileSync(target, "utf8"), first);
  writeFileSync(file, first + " ");
  await assert.rejects(run());
  assert.equal((await validate(mod)).ok, true);
  await assert.rejects(run("install", true));
  assert.equal(readFileSync(target, "utf8"), first);
  await run();
  assert.equal(readFileSync(target, "utf8"), first + " ");
  writeFileSync(target, "external");
  await assert.rejects(run("uninstall"));
  assert.equal(readFileSync(target, "utf8"), "external");
  writeFileSync(target, first + " ");
  await run("uninstall");
  assert.ok(!existsSync(target));
  await assert.rejects(run("uninstall"));
  writeFileSync(file, "{");
  assert.equal((await validate(mod)).ok, false);
  writeFileSync(file, first + " ");
  await assert.rejects(verified(mod));
});
