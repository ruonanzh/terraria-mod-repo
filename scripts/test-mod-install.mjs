import { test } from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { homedir, tmpdir } from "node:os";
import {
  cpSync,
  symlinkSync,
  readdirSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  existsSync,
} from "node:fs";
import {
  validate,
  verified,
  toolFailure,
  treeHash,
} from "../.pi/lib/mod-artifacts.ts";
import registerInstall from "../.pi/extensions/mod-install.ts";
import registerLint from "../.pi/extensions/mod-lint.ts";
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
  const { cwd, mod, save, file, target, state } = setup(t);
  const first = readFileSync(file, "utf8");
  writeFileSync(join(cwd, ".gamer-agent.local.json"), "{}");
  assert.match(
    (await validate(mod)).text,
    /^PARTIAL: .*Terraria assembly\.\nNEXT: Run try_set_game_dir/,
  );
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

function setup(t) {
  const cwd = fs.realpathSync.native(
    mkdtempSync(join(tmpdir(), "Pack – test ")),
  );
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
  return { cwd, mod, save, file, target, state, packRoot };
}

// Adapted from AOTA 4d2fb22 scripts/test-mod-install.mjs.
for (const conflict of [
  "invalid receipt",
  "changed receipt",
  "changed backup",
  "wrong identity",
]) {
  test(`install preserves files after a conflict: ${conflict}`, async (t) => {
    const { mod, save, target, packRoot } = setup(t);
    const record = join(mod, ".pi-mod.json");
    assert.ok((await validate(mod)).ok);
    if (conflict === "invalid receipt") {
      writeFileSync(record, "null");
      await assert.rejects(install(mod, "install", { save }), /record/);
      assert.equal(readFileSync(record, "utf8"), "null");
      assert.ok(!existsSync(target));
      return;
    }
    await install(mod, "install", { save });
    if (conflict === "wrong identity")
      writeFileSync(
        record,
        JSON.stringify({
          ...JSON.parse(readFileSync(record)),
          name: "foreign",
        }),
      );
    const receipt = readFileSync(record);
    const beforeReceipt = () => {
      if (conflict === "changed receipt") writeFileSync(record, "external");
      if (conflict === "changed backup") {
        const backup = readdirSync(packRoot).find((f) =>
          f.startsWith(".previous-"),
        );
        writeFileSync(join(packRoot, backup, "extra"), "external");
      }
    };
    await assert.rejects(
      install(mod, "uninstall", { save, beforeReceipt }),
      /Receipt mismatch|Installed copy changed|record/,
    );
    assert.ok(existsSync(target));
    if (conflict === "changed backup")
      assert.equal(
        readFileSync(join(packRoot, "my_pack", "extra"), "utf8"),
        "external",
      );
    if (conflict === "changed receipt")
      assert.equal(readFileSync(record, "utf8"), "external");
    else assert.deepEqual(readFileSync(record), receipt);
    assert.deepEqual(readdirSync(packRoot), ["my_pack"]);
  });
}

test("a concurrent uninstall cannot remove a project being updated", async (t) => {
  const { mod, save, target } = setup(t);
  assert.ok((await validate(mod)).ok);
  await install(mod, "install", { save });
  const updating = install(mod, "install", { save });
  const results = await Promise.allSettled([
    updating,
    install(mod, "uninstall", { save }),
  ]);
  assert.deepEqual(
    results.map((r) => r.status),
    ["fulfilled", "rejected"],
  );
  assert.ok(existsSync(target));
  await install(mod, "uninstall", { save });
});

// Registered tool assertions from AOTA 4d2fb22.
function assertPass({ content, details }) {
  assert.equal(details.ok, true, content);
  assert.match(content, /^PASS:/m);
  assert.doesNotMatch(content, /^NEXT:/m);
}

function assertFail({ content, details }) {
  assert.equal(details.ok, false, content);
  assert.match(content, /^FAIL:/m);
  assert.match(content, /^NEXT:/m);
}

function registered(t) {
  const s = setup(t);
  const previous = process.env.TERRARIA_TEST_SAVE;
  process.env.TERRARIA_TEST_SAVE = s.save;
  t.after(() => {
    if (previous === undefined) delete process.env.TERRARIA_TEST_SAVE;
    else process.env.TERRARIA_TEST_SAVE = previous;
  });
  const tools = new Map();
  const pi = {
    registerTool(tool) {
      tools.set(tool.name, tool);
    },
  };
  registerInstall(pi);
  registerLint(pi);
  const invoke = async (tool, modDir = "your_mods/my_pack", action, target) => {
    const out = await tools
      .get(tool)
      .execute("test", { modDir, action, target }, undefined, undefined, {
        cwd: s.cwd,
      });
    return { content: out.content[0].text, details: out.details };
  };
  return {
    ...s,
    validate: (modDir) => invoke("validate_mod", modDir),
    tool: tools.get("install_mod"),
    install: (modDir, action, target) =>
      invoke("install_mod", modDir, action, target),
    uninstall: (target) =>
      invoke("install_mod", undefined, "uninstall", target),
  };
}

test("validate and install the resource pack through the registered tools", async (t) => {
  const s = registered(t);
  assertPass(await s.validate());
  assertPass(await s.install());
  assert.deepEqual(readFileSync(s.target), readFileSync(s.file));
  const record = join(s.mod, ".pi-mod.json");
  const receipt = readFileSync(record);
  writeFileSync(s.file, "{");
  assertFail(await s.validate());
  const failed = await s.install();
  assertFail(failed);
  assert.match(failed.content, /NEXT: .*validate_mod/);
  assert.deepEqual(readFileSync(record), receipt);
  assertPass(await s.uninstall());
  assertFail(await s.uninstall());
});

test("an invalid action cannot uninstall a registered pack", async (t) => {
  const s = registered(t);
  assertPass(await s.validate());
  assertPass(await s.install());
  await assert.rejects(s.install(undefined, "remove"), /INVALID_ACTION/);
  assert.ok(existsSync(s.target));
});

test("the old pack parameter cannot silently install into Terraria", async (t) => {
  const s = playerFixture(t);
  assertPass(await s.validate());
  const args = { modDir: "your_mods/my_pack", packTarget: "modder" };
  await assert.rejects(
    s.tool.execute("test", args, undefined, undefined, { cwd: s.cwd }),
    /INVALID_TARGET/,
  );
  assert.ok(!existsSync(s.target) && !existsSync(s.other));
});

test("an invalid pack target cannot fall back to Terraria", async (t) => {
  const s = registered(t);
  assertPass(await s.validate());
  await assert.rejects(
    s.install(undefined, "install", "both"),
    /INVALID_TARGET/,
  );
  assert.ok(!existsSync(s.target));
  assertPass(await s.install());
  await assert.rejects(s.uninstall(null), /INVALID_TARGET/);
  assert.ok(existsSync(s.target));
});

function playerFixture(t) {
  const s = registered(t);
  const key = process.platform === "win32" ? "USERPROFILE" : "HOME";
  const previous = process.env[key];
  process.env[key] = s.cwd;
  t.after(() => {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  });
  assert.equal(homedir(), s.cwd);
  const player = join(s.cwd, ".gamer-agent-pi/terraria-modder/player");
  return {
    ...s,
    player,
    other: join(player, "ResourcePacks/my_pack/pack.json"),
    put: (target) => s.install(undefined, "install", target),
  };
}

test("a pack installed before the first player launch initializes only the selected client", async (t) => {
  const s = playerFixture(t);
  assertPass(await s.validate());
  const result = await s.put("modder");
  assert.ok(!existsSync(s.target));
  assert.ok(!existsSync(join(s.mod, ".pi-mod.json")));
  if (process.platform !== "darwin") {
    assertFail(result);
    assert.ok(!existsSync(s.player));
    return;
  }
  assertPass(result);
  assert.match(result.content, /^Client: TerrariaModder$/m);
  assert.equal(
    readFileSync(join(s.player, ".mintlab/version"), "utf8").trim(),
    "1",
  );
  assert.ok(!existsSync(join(s.player, "config.json")));
  assert.deepEqual(readFileSync(s.other), readFileSync(s.file));
  assertFail(await s.uninstall());
  assert.ok(existsSync(s.other));
  assertPass(await s.uninstall("modder"));
  assert.ok(!existsSync(s.other));
});

test(
  "an explicit client selects the correct code mod receipt on removal",
  { skip: process.platform !== "darwin" },
  async (t) => {
    const s = playerFixture(t);
    const library = join(s.player, "../TerrariaModder/mods/my_pack");
    mkdirSync(library, { recursive: true });
    cpSync(
      "reference/example_mod/mint_ping/modder/manifest.json",
      join(library, "manifest.json"),
    );
    writeFileSync(
      join(s.mod, ".pi-mod.json"),
      JSON.stringify({
        kind: "modder",
        name: "mint-ping",
        project: "my_pack",
        installedDir: "my_pack",
        hash: treeHash(library),
      }),
    );
    assertFail(await s.uninstall("vanilla"));
    assert.ok(existsSync(library));
    assertPass(await s.uninstall("modder"));
    assert.ok(!existsSync(library));
  },
);

test(
  "both packs update and uninstall independently without changing activation or priority",
  { skip: process.platform !== "darwin" },
  async (t) => {
    const s = playerFixture(t);
    const prefs = join(s.player, ".mintlab");
    mkdirSync(prefs, { recursive: true });
    mkdirSync(s.save);
    const config = new Map([
      [join(s.save, "config.json"), '{"ResourcePacks":[]}'],
      [
        join(s.player, "config.json"),
        '{"ResourcePacks":[{"FileName":"my_pack","Enabled":true,"SortingOrder":2}]}',
      ],
      [join(prefs, "enabled-mods.client.json"), '["my_pack"]'],
      [join(prefs, "version"), "1"],
    ]);
    for (const [path, data] of config) writeFileSync(path, data);
    const first = readFileSync(s.file);
    assertPass(await s.validate());
    assertPass(await s.put());
    const receipt = join(s.mod, ".pi-mod.json"),
      before = readFileSync(receipt);
    assertPass(await s.put("modder"));
    writeFileSync(
      s.file,
      JSON.stringify({ ...JSON.parse(first), Name: "New Title" }),
    );
    assertPass(await s.validate());
    assertPass(await s.put("modder"));
    assert.deepEqual(readFileSync(s.target), first);
    assert.deepEqual(readFileSync(receipt), before);
    assert.deepEqual(readFileSync(s.other), readFileSync(s.file));
    assertPass(await s.put("vanilla"));
    assert.deepEqual(readFileSync(s.target), readFileSync(s.file));
    const result = await s.uninstall("modder");
    assertPass(result);
    assert.match(result.content, /^Client: TerrariaModder$/m);
    assert.doesNotMatch(result.content, /^NOTE:/m);
    assert.ok(!existsSync(s.other) && existsSync(s.target));
    assertFail(await s.uninstall("modder"));
    assertPass(await s.uninstall("vanilla"));
    for (const [path, data] of config)
      assert.equal(readFileSync(path, "utf8"), data);
  },
);

test(
  "a modder pack cannot claim an unmanaged player directory or update a running one",
  { skip: process.platform !== "darwin" },
  async (t) => {
    const s = playerFixture(t);
    assertPass(await s.validate());
    mkdirSync(s.player, { recursive: true });
    const foreign = join(s.player, "external");
    writeFileSync(foreign, "keep");
    assertFail(await s.put("modder"));
    assert.deepEqual(readdirSync(s.player), ["external"]);
    rmSync(foreign);
    assertPass(await s.put("modder"));
    writeFileSync(join(s.player, ".mintlab/running"), String(process.pid));
    assertFail(await s.put("modder"));
    assertFail(await s.uninstall("modder"));
    assert.deepEqual(readFileSync(s.other), readFileSync(s.file));
    assertPass(await s.put("vanilla"));
  },
);

test("an unrecorded game returns NO_TARGET and creates no installation", async (t) => {
  const s = registered(t);
  assertPass(await s.validate());
  rmSync(join(s.cwd, ".gamer-agent.local.json"));
  const result = await s.install();
  assertFail(result);
  assert.equal(result.details.reason, "NO_TARGET");
  assert.match(result.content, /NEXT: .*try_set_game_dir/);
  assert.ok(!existsSync(s.target));
});

test("reject symlinked artifacts and destinations without writing through them", async (t) => {
  const s = registered(t);
  const outside = join(s.cwd, "outside");
  mkdirSync(outside);
  const link = join(s.cwd, "your_mods", "escape");
  symlinkSync(outside, link, "junction");
  for (const tool of [s.install, s.validate]) {
    for (const path of ["your_mods/missing", outside, "", link, null, 1])
      await assert.rejects(tool(path), /PROJECT|LINK/);
  }
  assertPass(await s.validate());
  mkdirSync(s.save);
  symlinkSync(outside, s.packRoot, "junction");
  assertFail(await s.install());
  symlinkSync(outside, join(s.mod, "pack", "escape"), "junction");
  assertFail(await s.validate());
  assert.deepEqual(readdirSync(outside), []);
});
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";

// Simulate failures at the receipt and rename boundaries on Windows and macOS.
for (const action of ["install", "uninstall"]) {
  for (const fault of ["cleanup", "restore", "occupied"]) {
    test(`${action} reports ${fault} failure and preserves the previous copy`, async (t) => {
      const s = registered(t);
      assertPass(await s.validate());
      assertPass(await s.install());
      const record = join(s.mod, ".pi-mod.json");
      const previous = readFileSync(s.target, "utf8");
      const receipt = readFileSync(record);
      const dir = join(s.packRoot, "my_pack");
      writeFileSync(s.file, previous + " ");
      assertPass(await s.validate());
      const { renameSync: rename, rmSync: remove } = fs;
      const deny = () => {
        throw Object.assign(Error("access denied"), { code: "EACCES" });
      };
      const failReceipt = () => {
        if (fault === "occupied") {
          mkdirSync(dir, { recursive: true });
          writeFileSync(s.target, "external");
        }
        deny();
      };
      const backupPrefix = join(s.packRoot, ".previous-");
      const mocks = [
        t.mock.method(fs, "rmSync", (path, opts) => {
          if (fault === "cleanup" && path.startsWith(backupPrefix)) deny();
          if (fault !== "cleanup" && path === record) failReceipt();
          return remove(path, opts);
        }),
        t.mock.method(fs, "renameSync", (from, to) => {
          if (fault !== "cleanup" && to === record) failReceipt();
          if (fault === "restore" && from.startsWith(backupPrefix)) deny();
          return rename(from, to);
        }),
      ];
      syncBuiltinESMExports();
      let result;
      try {
        result = await s.install(undefined, action);
      } finally {
        for (const m of mocks) m.mock.restore();
        syncBuiltinESMExports();
      }
      const backup = readdirSync(s.packRoot).find((f) =>
        f.startsWith(".previous-"),
      );
      assert.ok(backup);
      const path = join(s.packRoot, backup);
      assert.equal(readFileSync(join(path, "pack.json"), "utf8"), previous);
      assert.ok(result.content.includes(path));
      assert.equal(result.details.ok, false);
      if (fault === "cleanup") {
        assert.match(result.content, /^PARTIAL:.*\nNEXT:/);
        assert.match(
          result.content,
          /NEXT: Check write access.*reported path.*before cleanup/,
        );
        assert.equal(result.details.reason, action.toUpperCase() + "_CLEANUP");
        assert.equal(result.details.installed, action === "install");
        assert.equal(existsSync(record), action === "install");
        assert.equal(existsSync(s.target), action === "install");
        if (action === "install") {
          assert.equal(readFileSync(s.target, "utf8"), previous + " ");
          assert.notDeepEqual(readFileSync(record), receipt);
        }
      } else {
        assertFail(result);
        assert.equal(result.details.reason, "RESTORE_FAILED");
        assert.ok(result.content.includes(dir));
        assert.deepEqual(readFileSync(record), receipt);
        if (fault === "occupied")
          assert.equal(readFileSync(s.target, "utf8"), "external");
      }
    });
  }
}

for (const fault of [
  "stage collision",
  "receipt collision",
  "stage reused",
  "receipt reused",
  "stage extra",
  "nested junction",
]) {
  test(`rollback preserves unrelated files after ${fault}`, async (t) => {
    const s = registered(t);
    assertPass(await s.validate());
    const { writeFileSync: write, mkdirSync: mkdir } = fs;
    let external;
    const mocks = [
      t.mock.method(fs, "mkdirSync", (path, opts) => {
        if (
          fault === "stage collision" &&
          path.startsWith(join(s.packRoot, ".stage-")) &&
          !external
        ) {
          mkdir(path);
          external = join(path, "foreign");
          write(external, "external");
        }
        return mkdir(path, opts);
      }),
      t.mock.method(fs, "writeFileSync", (path, data, opts) => {
        if (path.startsWith(join(s.mod, ".pi-mod.json."))) {
          if (fault === "receipt collision") {
            external = path;
            write(path, "external");
          }
          if (fault === "nested junction") {
            const content = join(
              s.packRoot,
              readdirSync(s.packRoot).find((f) => f.startsWith(".stage-")),
              "Content",
            );
            const outside = join(s.cwd, "moved");
            fs.renameSync(content, outside);
            fs.symlinkSync(outside, content, "junction");
            external = join(outside, "Localization", "en-US.json");
            throw Error("injected");
          }
          if (fault === "stage extra") {
            external = join(
              s.packRoot,
              readdirSync(s.packRoot).find((f) => f.startsWith(".stage-")),
              "foreign",
            );
            write(external, "external");
            throw Error("injected");
          }
        }
        return write(path, data, opts);
      }),
    ];
    syncBuiltinESMExports();
    try {
      const beforeReceipt = () => {
        const name = readdirSync(s.mod).find((f) =>
          f.startsWith(".pi-mod.json."),
        );
        if (fault === "stage reused") {
          const stage = join(
            s.packRoot,
            ".stage-" + name.slice(".pi-mod.json.".length),
          );
          mkdir(stage);
          external = join(stage, "foreign");
        } else if (fault === "receipt reused") {
          external = join(s.mod, name);
          fs.renameSync(external, external + ".moved");
        }
        write(external, "external");
        throw Error("injected");
      };
      await install(s.mod, "install", { save: s.save, beforeReceipt }).catch(
        (e) => assert.match(String(e), /injected|EEXIST/),
      );
    } finally {
      for (const m of mocks) m.mock.restore();
      syncBuiltinESMExports();
    }
    assert.ok(external);
    assert.equal(
      readFileSync(external, "utf8"),
      fault === "nested junction"
        ? readFileSync(
            join(s.mod, "pack/Content/Localization/en-US.json"),
            "utf8",
          )
        : "external",
    );
    assert.ok(!existsSync(join(s.mod, ".pi-mod.json")));
  });
}

test("workspace aliases share the installation lock", async (t) => {
  const s = registered(t);
  assertPass(await s.validate());
  assertPass(await s.install());
  const alias = mkdtempSync(join(tmpdir(), "workspace-alias-"));
  t.after(() => rmSync(alias, { recursive: true, force: true }));
  symlinkSync(s.cwd, join(alias, "workspace"), "junction");
  const updating = s.install();
  const result = await install(
    join(alias, "workspace", "your_mods", "my_pack"),
    "uninstall",
    { save: s.save },
  ).catch((e) => String(e));
  const updated = await updating;
  assert.match(String(result), /in progress/);
  assertPass(updated);
  assert.match(updated.content, /^Client: Terraria$/m);
  assert.match(updated.content, /^NOTE: .*priority/m);
});

test(
  "Windows install receipts survive a differently cased project path",
  {
    skip: process.platform !== "win32",
  },
  async (t) => {
    const s = setup(t);
    const alias = join(s.cwd, "your_mods", "MY_PACK");
    assert((await validate(s.mod)).ok);
    assert((await install(s.mod, "install", { save: s.save })).ok);
    assert((await install(alias, "uninstall", { save: s.save })).ok);
    assert(!existsSync(s.target));
    assert((await install(alias, "install", { save: s.save })).ok);
    assert((await install(s.mod, "uninstall", { save: s.save })).ok);
  },
);

test(
  "a legacy Windows receipt keeps its verified install name across upgrades",
  {
    skip: process.platform !== "win32",
  },
  async (t) => {
    const s = setup(t);
    const receipt = join(s.mod, ".pi-mod.json");
    assert((await validate(s.mod)).ok);
    assert((await install(s.mod, "install", { save: s.save })).ok);
    const original = JSON.parse(readFileSync(receipt, "utf8"));
    const legacy = {
      ...original,
      project: "MY_PACK",
      name: "MY_PACK",
      installedDir: "MY_PACK",
    };
    writeFileSync(receipt, JSON.stringify(legacy));
    assert((await install(s.mod, "install", { save: s.save })).ok);
    assert.deepEqual(JSON.parse(readFileSync(receipt, "utf8")), legacy);
    const other = join(s.cwd, "your_mods", "other");
    symlinkSync(s.mod, other, "junction");
    writeFileSync(
      receipt,
      JSON.stringify({
        ...legacy,
        project: "other",
        name: "other",
        installedDir: "other",
      }),
    );
    await assert.rejects(
      install(s.mod, "uninstall", { save: s.save }),
      /Receipt mismatch|LINK/,
    );
    assert(existsSync(s.target));
    writeFileSync(receipt, JSON.stringify(legacy));
    assert((await install(s.mod, "uninstall", { save: s.save })).ok);
    assert(!existsSync(s.target));
  },
);

test("legacy receipt remains untouched", async (t) => {
  const s = setup(t);
  const path = join(s.mod, ".pi-mod.json");
  const legacy = JSON.stringify({
    kind: "tml",
    project: "my_pack",
    installedDir: "Old.tmod",
    name: "Old",
    hash: "0".repeat(64),
  });
  writeFileSync(path, legacy);
  await assert.rejects(
    install(s.mod, "uninstall", { save: s.save }),
    /Package type changed/,
  );
  assert.equal(readFileSync(path, "utf8"), legacy);
});

test("reject mixed, legacy and empty projects before compilation", async (t) => {
  const { mod } = setup(t);
  mkdirSync(join(mod, "modder"));
  assert.match((await validate(mod)).text, /Choose exactly one input/);
  rmSync(join(mod, "pack"), { recursive: true });
  assert.match((await validate(mod)).text, /Empty project input/);
  mkdirSync(join(mod, "src", "Legacy"), { recursive: true });
  writeFileSync(join(mod, "src", "Legacy", "build.txt"), "");
  assert.match((await validate(mod)).text, /Unsupported project entry/);
});
test("Core rejects underscores and unsafe DLL names before runtime checks", async (t) => {
  const { mod } = setup(t);
  rmSync(join(mod, "pack"), { recursive: true });
  const root = join(mod, "modder");
  mkdirSync(root);
  writeFileSync(join(root, "X.cs"), "");
  for (const [field, value] of [
    ["id", "mint_ping"],
    ["entry_dll", "../X.dll"],
    ["version", "1.2.x"],
    ["author", " "],
    ["description", ""],
    ["dependencies", {}],
  ]) {
    writeFileSync(
      join(root, "manifest.json"),
      JSON.stringify({
        id: "mint-ping",
        entry_dll: "X.dll",
        version: "1.0.0",
        name: "X",
        author: "X",
        description: "X",
        [field]: value,
      }),
    );
    assert.match(
      (await validate(mod)).text,
      new RegExp("Invalid manifest field: " + field),
    );
  }
});
test("invalid language JSON blocks validation and external packs survive name conflicts", async (t) => {
  const { mod, save, target, packRoot } = setup(t);
  const locale = join(mod, "pack", "Content", "Localization");
  mkdirSync(locale, { recursive: true });
  const file = join(locale, "en-US.json");
  writeFileSync(file, "{");
  assert.match((await validate(mod)).text, /FAIL: .*en-US.json/);
  writeFileSync(file, '{"UI":{"Play":"Mint"}}');
  assert.ok((await validate(mod)).ok);
  mkdirSync(join(packRoot, "my_pack"), { recursive: true });
  writeFileSync(target, "external");
  await assert.rejects(
    install(mod, "install", { save }),
    /Install target occupied/,
  );
  assert.equal(readFileSync(target, "utf8"), "external");
  assert.ok(!existsSync(join(mod, ".pi-mod.json")));
});
