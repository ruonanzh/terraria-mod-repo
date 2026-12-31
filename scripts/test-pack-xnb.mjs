import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { readPaths, savePaths } from "../.pi/lib/game-paths.ts";
import { pythonPath } from "../.pi/lib/pack-xnb.ts";
import { validate, verified } from "../.pi/lib/mod-artifacts.ts";

function setup(t) {
  const cwd = mkdtempSync(join(tmpdir(), "pack xnb "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const mod = join(cwd, "your_mods/test");
  const root = join(mod, "pack/Content");
  const put = (key, data) => {
    const file = join(root, key);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
    return file;
  };
  put("../pack.json", '{"Name":"Test","Version":{"major":1,"minor":0}}');
  savePaths(cwd, { gameAssembly: join(cwd, "Terraria.exe") });
  const cli = (name, ...args) =>
    execFileSync(
      process.execPath,
      [resolve("tools/" + name + ".mjs"), ...args],
      { cwd, encoding: "utf8", stdio: "pipe", windowsHide: true },
    );
  return { mod, root, put, cli };
}

function wav() {
  const wav = Buffer.alloc(44 + 640);
  wav.write("RIFF");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(32000, 24);
  wav.writeUInt32LE(64000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(640, 40);
  wav.writeInt16LE(12345, 48);
  return wav;
}

test("CLI help works before configuring the workspace", (t) => {
  const { cli } = setup(t);
  for (const name of ["sound", "font"]) {
    const usage = cli(name, "--help");
    assert.ok(usage.includes("tools/" + name + ".mjs"));
    assert.doesNotMatch(usage, /FAIL/);
  }
});

test("a sound from a chat URL survives a repeat edit, validation and WAV delivery", async (t) => {
  const { cli, mod, put } = setup(t);
  const file = put("../../../\u97f3 \u6548 #1.wav", wav());
  const out = "your_mods/test/pack/Content/Sounds/Custom/chime.xnb";
  const listen = "your_mods/test/.preview/chime (2).wav";
  for (const source of [pathToFileURL(file).href, file])
    assert.match(
      cli("sound", "pack", source, out),
      /PASS:.*\nXNB: .*chime.xnb/,
    );
  assert.match(cli("sound", "extract", out, listen), /chime%20%282%29.wav/);
  assert.deepEqual(
    readFileSync(join(dirname(dirname(mod)), listen)).subarray(-640),
    wav().subarray(-640),
  );
  assert.match(
    (await validate(mod)).text,
    /Sound: Content\/Sounds\/Custom\/chime.xnb checked/,
  );
  const wrong = put(
    "Fonts/Combat_Text.xnb",
    readFileSync(join(mod, "pack/Content/Sounds/Custom/chime.xnb")),
  );
  assert.match(
    (await validate(mod)).text,
    /FAIL: .*Expected a DynamicSpriteFont XNB/,
  );
  rmSync(wrong);
  assert.throws(() => cli("sound", "pack", file, "outside.xnb"));
});

test("raw media and unverified encodings do not prevent installing the rest of a pack", async (t) => {
  const { mod, put } = setup(t);
  put("Sounds/Chat.wav", wav());
  put("Fonts/Mouse_Text.ttf", "attachment");
  const header = Buffer.from("584e427705400f0000000102030405", "hex");
  put("Sounds/Odd.xnb", header);
  const result = await validate(mod);
  assert.match(result.text, /WARN: Content\/Sounds\/Chat.wav/);
  assert.match(result.text, /WARN: Content\/Fonts\/Mouse_Text.ttf/);
  assert.match(
    result.text,
    /NOTE: Content\/Sounds\/Odd.xnb: XNB format not verified/,
  );
  assert.equal((await verified(mod)).kind, "pack");
});

test("a truncated sound or font fails validation with one recovery step", async (t) => {
  const { mod, put } = setup(t);
  for (const file of ["Sounds/Dig_2.xnb", "Fonts/Death_Text.xnb"]) {
    const p = put(file, "XNBw");
    const result = await validate(mod);
    assert.equal(result.ok, false);
    assert.ok(result.text.includes("Content/" + file + ": Invalid XNB data."));
    assert.equal(result.text.match(/NEXT:/g)?.length, 1);
    rmSync(p);
  }
});

test(
  "the font CLI reads vanilla LZX fonts, keeps Chinese glyphs and revises the same XNB",
  {
    skip: process.env.TERRARIA_ASSET_LIVE !== "1",
  },
  async (t) => {
    const { mod, cli } = setup(t);
    const cwd = dirname(dirname(mod));
    const { gameDir, gameAssembly } = readPaths(process.cwd());
    savePaths(cwd, { gameDir, gameAssembly });
    const ttf = join(cwd, "test (1).ttf");
    execFileSync(pythonPath(), [
      "-IB",
      "-c",
      "from PIL import ImageFont; import sys; open(sys.argv[1], 'wb').write(ImageFont.load_default(size=20).font_bytes)",
      ttf,
    ]);
    const dest = "your_mods/test/pack/Content/Fonts/Death_Text.xnb";
    function preview(source, text) {
      const file = "your_mods/test/.preview/sample.png";
      cli("font", "preview", "--source", source, "--text", text, "--out", file);
      return readFileSync(join(cwd, file));
    }
    const original = preview("Death_Text", "AB");
    const edit = (target, text) =>
      cli(
        "font",
        "replace",
        "--target",
        target,
        "--font",
        pathToFileURL(ttf).href,
        "--characters",
        text,
        "--out",
        dest,
      );
    assert.match(edit("Death_Text", "A\u5251\u528d"), /NOTE: .*2 requested characters/);
    const first = preview(dest, "A");
    edit(dest, "B");
    assert.deepEqual(preview(dest, "A"), first);
    assert.notDeepEqual(preview(dest, "AB"), original);
    assert.deepEqual(preview(dest, "\u5251\u528d"), preview("Death_Text", "\u5251\u528d"));
    assert.match(
      (await validate(mod)).text,
      /Font: Content\/Fonts\/Death_Text.xnb checked/,
    );
  },
);

test("sound and font routes use the shared pack workflow and distinct preview links", () => {
  const read = (name) =>
    readFileSync(".pi/skills/" + name + "/SKILL.md", "utf8");
  for (const name of ["sound", "font"]) {
    assert.ok(read("mod-creator").includes("../" + name + "/SKILL.md"));
    assert.ok(read("how-to-speak").includes("../" + name + "/SKILL.md"));
    assert.match(read(name), /`validate_mod`\s*```json/);
  }
  assert.match(read("sound"), /\]\(your_mods\/.*\.preview\/.*\.wav\)/);
  assert.match(read("font"), /!\[.*?\]\(your_mods\/.*\.preview\/.*\.png\)/);
});
