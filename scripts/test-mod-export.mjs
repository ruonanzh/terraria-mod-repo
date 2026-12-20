import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  linkSync,
  rmSync,
  cpSync,
  writeFileSync,
  realpathSync,
  symlinkSync,
  existsSync,
} from "node:fs";
import { validate, sha, treeHash } from "../.pi/lib/mod-artifacts.ts";
import register from "../.pi/extensions/export-mod.ts";

function setup(t) {
  const cwd = realpathSync.native(mkdtempSync(join(tmpdir(), "share space ")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const mod = join(cwd, "your_mods", "example"),
    gameAssembly = join(cwd, "Terraria.exe");
  cpSync("reference/example_mod/resource_pack", mod, { recursive: true });
  writeFileSync(gameAssembly, "game");
  writeFileSync(
    join(cwd, ".gamer-agent.local.json"),
    JSON.stringify({ gameAssembly, gameDir: cwd }),
  );
  let tool;
  register({
    registerTool(x) {
      tool = x;
    },
  });
  return {
    mod,
    run: (modDir = mod) =>
      tool.execute("", { modDir }, undefined, undefined, { cwd }),
  };
}
test("export validated pack twice without overwrite or metadata", async (t) => {
  const { mod, run } = setup(t);
  assert.match((await run()).content[0].text, /^FAIL:.*\nNEXT:/s);
  for (const file of ["workshop.json", "notes.txt", "Content/private.log"])
    writeFileSync(join(mod, "pack", file), "private");
  assert.ok((await validate(mod)).ok);
  const a = await run(),
    b = await run();
  assert.match(a.content[0].text, /^PASS:/);
  assert.notEqual(a.details.zip, b.details.zip);
  assert.equal(sha(a.details.zip), a.details.sha256);
  const list = execFileSync(
    process.platform === "win32" ? "tar" : "unzip",
    [process.platform === "win32" ? "-tf" : "-Z1", a.details.zip],
    { encoding: "utf8" },
  )
    .trim()
    .split(/\r?\n/)
    .filter((x) => !x.endsWith("/"))
    .sort();
  assert.deepEqual(list, ["Content/Localization/en-US.json", "pack.json"]);
  assert.deepEqual(a.details.files, list);
  writeFileSync(join(mod, "pack/pack.json"), "{}");
  assert.match((await run()).content[0].text, /^FAIL:/);
});
test("reject paths outside project and linked dist", async (t) => {
  const { mod, run } = setup(t);
  await assert.rejects(run("../outside"), /PROJECT/);
  assert.ok((await validate(mod)).ok);
  symlinkSync(mod, join(mod, "dist"), "junction");
  assert.match((await run()).content[0].text, /^FAIL:/);
  assert.ok(!existsSync(join(mod, ".pi-mod.json")));
});

test("never export hard-linked assets or an empty selection", async (t) => {
  const { mod, run } = setup(t);
  const asset = join(mod, "pack/Content/Localization/en-US.json");
  linkSync(asset, join(mod, "private.json"));
  assert.ok((await validate(mod)).ok);
  assert.match((await run()).content[0].text, /EXPORT_PATH/);
  rmSync(asset);
  writeFileSync(join(mod, "pack/Content/debug.log"), "private");
  assert.ok((await validate(mod)).ok);
  assert.match((await run()).content[0].text, /EXPORT_EMPTY/);
  assert.ok(!existsSync(join(mod, "dist")));
});

test(
  "block Windows device filenames",
  { skip: process.platform === "win32" },
  async (t) => {
    const { mod, run } = setup(t);
    writeFileSync(join(mod, "pack/Content/Localization/CON.json"), "{}");
    assert.ok((await validate(mod)).ok);
    assert.match((await run()).content[0].text, /EXPORT_PATH/);
  },
);

test("retain theme assets and identify pack version", async (t) => {
  const { mod, run } = setup(t);
  const assets = [
    "Localization/en-US.csv",
    "Music/Music_6.ogg",
    "Music/Music_9.mp3",
    "Music/Music_3.wav",
    "Images/Item_1.xnb",
    "Sounds/Chat.xnb",
  ];
  for (const file of [...assets, "Music/notes.wav", "Other/Chat.xnb"]) {
    mkdirSync(join(mod, "pack/Content", file.split("/")[0]), {
      recursive: true,
    });
    writeFileSync(join(mod, "pack/Content", file), "fixture");
  }
  assert.ok((await validate(mod)).ok);
  const { details } = await run();
  assert.deepEqual(
    details.files,
    [
      "pack.json",
      "Content/Localization/en-US.json",
      ...assets.map((f) => "Content/" + f),
    ].sort(),
  );
  assert.match(details.zip, /-1\.0-/);
});

test("forged pack version cannot redirect ZIP output", async (t) => {
  const { mod, run } = setup(t);
  assert.ok((await validate(mod)).ok);
  const pack = join(mod, "pack");
  const record = join(mod, "obj/validation/current.json");
  const r = JSON.parse(readFileSync(record, "utf8"));
  writeFileSync(
    join(pack, "pack.json"),
    JSON.stringify({
      Name: "demo",
      Version: { major: "x/../../escape", minor: 0 },
    }),
  );
  r.inputHash = r.artifactHash = treeHash(pack);
  writeFileSync(record, JSON.stringify(r));
  assert.match((await run()).content[0].text, /EXPORT_PATH/);
  assert.ok(!existsSync(join(mod, "dist")));
});
