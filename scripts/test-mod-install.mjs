import { test } from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { homedir, tmpdir } from "node:os";
import {
  cpSync,
  symlinkSync,
  readdirSync,
  mkdirSync,
  realpathSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  existsSync,
} from "node:fs";
import { validate, verified, toolFailure } from "../.pi/lib/mod-artifacts.ts";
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
test("pack updates use validated input, tolerate game upgrades and preserve the last working copy on failure", async (t) => {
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
  assert.match((await validate(mod)).text, /^PARTIAL/);
  writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify(state));
  assert.equal((await validate(mod)).ok, true);
  writeFileSync(state.gameAssembly, "upgrade");
  assert.equal((await verified(mod)).kind, "pack");
  assert.ok((await install(mod, { save })).ok);
  writeFileSync(join(cwd, ".gamer-agent.local.json"), "{");
  await assert.rejects(validate(mod));
  writeFileSync(join(cwd, ".gamer-agent.local.json"), JSON.stringify(state));
  await assert.rejects(verified(mod));
  assert.equal((await validate(mod)).ok, true);
  await install(mod, { save });
  assert.equal(readFileSync(target, "utf8"), first);
  const receipt = join(mod, ".pi-mod.json"),
    before = readFileSync(receipt);
  writeFileSync(file, first + " ");
  await assert.rejects(install(mod, { save }));
  assert.equal((await validate(mod)).ok, true);
  await assert.rejects(
    install(mod, {
      save,
      beforeReceipt() {
        throw Error("injected");
      },
    }),
    /injected/,
  );
  assert.equal(readFileSync(target, "utf8"), first);
  assert.deepEqual(readFileSync(receipt), before);
  await install(mod, { save });
  assert.equal(readFileSync(target, "utf8"), first + " ");
  writeFileSync(file, "{");
  assert.equal((await validate(mod)).ok, false);
  writeFileSync(file, first + " ");
  await assert.rejects(verified(mod));
});

function setup(t) {
  const cwd = realpathSync.native(mkdtempSync(join(tmpdir(), "Pack – test ")));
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

test("invalid records cannot claim occupied directories or escape the install root", async (t) => {
  const s = registered(t);
  assertPass(await s.validate());
  const receipt = join(s.mod, ".pi-mod.json");
  const outside = join(s.save, "foreign"),
    inside = join(s.packRoot, "other");
  const keep = [outside, inside, join(s.packRoot, "my_pack")];
  for (const path of keep) {
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, "pack.json"), "other");
  }
  const record = {
    project: "my_pack",
    name: "my_pack",
    kind: "pack",
    installedDir: "my_pack",
  };
  for (const data of [
    "{",
    { ...record, project: "other" },
    { ...record, installedDir: "other" },
    { ...record, installedDir: "../foreign" },
  ]) {
    writeFileSync(
      receipt,
      typeof data === "string" ? data : JSON.stringify(data),
    );
    assertPass(await s.install());
    for (const dir of keep)
      assert.equal(readFileSync(join(dir, "pack.json"), "utf8"), "other");
  }
});

test("a pack update replaces the entire directory, including old Workshop metadata", async (t) => {
  const s = registered(t);
  const extra = "Content/Localization/fr-FR.json";
  const previous = join(s.packRoot, "my_pack", extra);
  writeFileSync(join(s.mod, "pack", extra), '{"UI":{"Play":"Jouer"}}');
  assertPass(await s.validate());
  assertPass(await s.install());
  assert.ok(existsSync(previous));
  const metadata = join(s.packRoot, "my_pack", "workshop.json");
  writeFileSync(metadata, '{"id":42}');
  const stray = join(s.packRoot, "my_pack/Content/Localization/extra.json");
  writeFileSync(stray, "{}");
  rmSync(join(s.mod, "pack", extra));
  writeFileSync(s.file, readFileSync(s.file, "utf8") + " ");
  assertPass(await s.validate());
  assertPass(await s.install());
  assert.ok(!existsSync(previous));
  assert.ok(!existsSync(metadata));
  assert.ok(!existsSync(stray));
  assert.deepEqual(readFileSync(s.target), readFileSync(s.file));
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
  const invoke = async (tool, params) => {
    const out = await tools
      .get(tool)
      .execute(
        "test",
        { modDir: "your_mods/my_pack", ...params },
        undefined,
        undefined,
        {
          cwd: s.cwd,
        },
      );
    return { content: out.content[0].text, details: out.details };
  };
  return {
    ...s,
    validate: (params) => invoke("validate_mod", params),
    tool: tools.get("install_mod"),
    install: (params) => invoke("install_mod", params),
  };
}

test("validate and install the resource pack through the registered tools", async (t) => {
  const s = registered(t);
  assertPass(await s.validate());
  assertPass(await s.install());
  assert.deepEqual(readFileSync(s.target), readFileSync(s.file));
  const record = join(s.mod, ".pi-mod.json");
  const receipt = readFileSync(record),
    previous = readFileSync(s.target);
  writeFileSync(s.file, "{");
  assertFail(await s.validate());
  const failed = await s.install();
  assertFail(failed);
  assert.match(failed.content, /NEXT: .*validate_mod/);
  assert.deepEqual(readFileSync(record), receipt);
  assert.deepEqual(readFileSync(s.target), previous);
});

test("install_mod has no action option and rejects obsolete requests", async (t) => {
  const s = registered(t);
  assertPass(await s.validate());
  const { parameters } = s.tool;
  assert.ok(!("action" in (parameters.properties ?? parameters)));
  for (const action of ["uninstall", "remove"])
    await assert.rejects(s.install({ action }), /INVALID_ACTION/);
  assert.ok(!existsSync(s.target));
  assertPass(await s.install({ action: "install" }));
  await assert.rejects(s.install({ action: "uninstall" }), /INVALID_ACTION/);
  assert.deepEqual(readFileSync(s.target), readFileSync(s.file));
});

const names = ["my_pack", "my_pack_pimod", "my_pack_pimod1", "my_pack_pimod2"];
for (const [count, expected] of names.entries()) {
  test(`first installation skips ${count} occupied names and keeps its recorded directory`, async (t) => {
    const s = registered(t);
    const taken = names.slice(0, count);
    for (const name of taken) {
      mkdirSync(join(s.packRoot, name), { recursive: true });
      writeFileSync(join(s.packRoot, name, "pack.json"), "external");
    }
    const record = join(s.mod, ".pi-mod.json");
    const dir = join(s.packRoot, expected);
    const dest = join(dir, "pack.json");
    assertPass(await s.validate());
    const result = await s.install();
    assertPass(result);
    assert.ok(result.content.includes(dir));
    assert.equal(JSON.parse(readFileSync(record)).installedDir, expected);
    assert.deepEqual(readFileSync(dest), readFileSync(s.file));
    for (const name of taken) {
      assert.equal(
        readFileSync(join(s.packRoot, name, "pack.json"), "utf8"),
        "external",
      );
      rmSync(join(s.packRoot, name), { recursive: true });
    }
    writeFileSync(dest, "edited in the game directory");
    writeFileSync(
      s.file,
      JSON.stringify({
        ...JSON.parse(readFileSync(s.file)),
        Name: "Updated",
      }),
    );
    assertPass(await s.validate());
    assertPass(await s.install());
    assert.deepEqual(readFileSync(dest), readFileSync(s.file));
    assert.deepEqual(readdirSync(s.packRoot), [expected]);
    rmSync(dir, { recursive: true });
    assertPass(await s.install());
    assert.deepEqual(readFileSync(dest), readFileSync(s.file));
    assert.deepEqual(readdirSync(s.packRoot), [expected]);
  });
}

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
  for (const target of ["both", null])
    await assert.rejects(s.install({ target }), /INVALID_TARGET/);
  assert.ok(!existsSync(s.target));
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
    put: (target) => s.install({ target }),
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
});

test(
  "both clients update their recorded directories without changing activation or priority",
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
    mkdirSync(join(s.packRoot, "my_pack"), { recursive: true });
    writeFileSync(s.target, "other");
    const fallback = join(s.packRoot, "my_pack_pimod", "pack.json");
    assertPass(await s.put());
    const receipt = join(s.mod, ".pi-mod.json"),
      before = readFileSync(receipt);
    assertPass(await s.put("modder"));
    const extra = join(s.player, "ResourcePacks/my_pack/extra.txt");
    writeFileSync(extra, "old");
    writeFileSync(
      s.file,
      JSON.stringify({ ...JSON.parse(first), Name: "New Title" }),
    );
    assertPass(await s.validate());
    assertPass(await s.put("modder"));
    assert.ok(!existsSync(extra));
    assert.deepEqual(readFileSync(fallback), first);
    assert.deepEqual(readFileSync(receipt), before);
    assert.deepEqual(readFileSync(s.other), readFileSync(s.file));
    assertPass(await s.put("vanilla"));
    assert.equal(readFileSync(s.target, "utf8"), "other");
    assert.deepEqual(readFileSync(fallback), readFileSync(s.file));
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
    for (const modDir of ["your_mods/missing", outside, "", link, null, 1])
      await assert.rejects(tool({ modDir }), /PROJECT|LINK/);
  }
  assertPass(await s.validate());
  mkdirSync(s.save);
  symlinkSync(outside, s.packRoot, "junction");
  assertFail(await s.install());
  symlinkSync(outside, join(s.mod, "pack", "escape"), "junction");
  assertFail(await s.validate());
  assert.deepEqual(readdirSync(outside), []);
});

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
    assert((await install(s.mod, { save: s.save })).ok);
    writeFileSync(s.file, readFileSync(s.file, "utf8") + " ");
    assert((await validate(alias)).ok);
    assert((await install(alias, { save: s.save })).ok);
    assert.deepEqual(readFileSync(s.target), readFileSync(s.file));
    assert.deepEqual(readdirSync(s.packRoot), ["my_pack"]);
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
    assert((await install(s.mod, { save: s.save })).ok);
    const original = JSON.parse(readFileSync(receipt, "utf8"));
    const legacy = {
      ...original,
      project: "MY_PACK",
      name: "MY_PACK",
      installedDir: "MY_PACK",
    };
    writeFileSync(receipt, JSON.stringify(legacy));
    assert((await install(s.mod, { save: s.save })).ok);
    const updated = JSON.parse(readFileSync(receipt, "utf8"));
    assert.equal(updated.installedDir, legacy.installedDir);
    assert.deepEqual(readFileSync(s.target), readFileSync(s.file));
    assert.equal(readdirSync(s.packRoot).length, 1);
  },
);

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
test("invalid language JSON blocks validation and a correction can be installed", async (t) => {
  const { mod, save, packRoot } = setup(t);
  const locale = join(mod, "pack", "Content", "Localization");
  mkdirSync(locale, { recursive: true });
  const file = join(locale, "en-US.json");
  writeFileSync(file, "{");
  assert.match((await validate(mod)).text, /FAIL: .*en-US.json/);
  writeFileSync(file, '{"UI":{"Play":"Mint"}}');
  assert.ok((await validate(mod)).ok);
  await install(mod, { save });
  assert.equal(
    readFileSync(
      join(packRoot, "my_pack", "Content", "Localization", "en-US.json"),
      "utf8",
    ),
    '{"UI":{"Play":"Mint"}}',
  );
});

test("a pack combines text and music, unchecked formats stay installable and empty tracks block a stale install", async (t) => {
  const { mod, save, packRoot } = setup(t);
  const music = join(mod, "pack/Content/Music");
  mkdirSync(music);
  const clip = join(music, "Music_6.ogg");
  writeFileSync(clip, "");
  const empty = await validate(mod);
  assert(!empty.ok);
  assert.match(empty.text, /Music_6\.ogg.*empty/);
  assert.equal(empty.text.match(/NEXT:/g)?.length, 1);
  await assert.rejects(install(mod, { save }));
  rmSync(clip);
  writeFileSync(join(music, "Music_6.flac"), "unknown encoding");
  writeFileSync(join(mod, "pack/Content/Localization/de-DE.csv"), "Key,Translation\nUI.Play,Spielen");
  const result = await validate(mod);
  assert(result.ok, result.text);
  assert.match(result.text, /NOTE: CSV/);
  assert.match(result.text, /NOTE: .*Music_6.flac/);
  assert((await install(mod, { save })).ok);
  assert.equal(readFileSync(join(packRoot, "my_pack/Content/Music/Music_6.flac"), "utf8"), "unknown encoding");
});
