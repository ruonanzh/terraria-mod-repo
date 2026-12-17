import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import register from "../.pi/extensions/mod-lint.ts";
import { diagnose } from "../.pi/lib/tml-diagnostics.ts";

const tml = process.env.TML_DIAGNOSTIC_DIR;
const messages = "Mods.Example.Messages";
const key = messages + ".Activated";
const translations = JSON.stringify({ [key]: "Hello {0}" });

function check(name, sources, verify) {
  test(name, { skip: !tml }, async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "loc-check-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const root = join(dir, "Example");
    const files = { "build.txt": "version = 1.0", ...sources };
    for (const [file, text] of Object.entries(files)) {
      const path = join(root, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
    }
    verify(await diagnose(root, Object.keys(files), tml));
  });
}

const clean = ({ errors, warnings }) => {
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
};

check(
  "reject unrecognized localization filenames only in localization paths",
  {
    "Localization/en_US.hjson": translations,
    "Localization/messages/zh-CN.hjson": translations,
    "Data/options.hjson": translations,
  },
  ({ errors }) => {
    assert.equal(errors.length, 2);
    assert.match(errors.join(" "), /en_US.*zh-CN/);
  },
);

check(
  "detect duplicated file and directory prefixes",
  {
    "Localization/en-US_Mods.Example.hjson": translations,
    "Localization/zh-Hans/Mods.Example.hjson": translations,
  },
  ({ errors }) => {
    assert.equal(errors.length, 2);
    for (const error of errors)
      assert.match(error, /duplicate.*Mods\.Example/i);
  },
);

check(
  "resolve effective keys across files, directory prefixes and cultures",
  {
    "A.cs": `class A { string Read() => Language.GetTextValue("${key}", 1); }`,
    "Localization/en-US_Mods.Example.hjson":
      '{ "Messages": { "Activated": "Hello {0}" } }',
    "Localization/zh-Hans/Mods.Example.Messages.hjson": 'Activated: "Hi {0}"',
    "fr-FR.hjson": translations,
  },
  clean,
);

check(
  "reject a missing local key with its C# location, skip dynamic and external lookups",
  {
    "Call.cs": `class A {
    string Bad() => Terraria.Localization.Language.GetTextValue("Mods.Example.Bad");
    string Variable(string k) => Language.GetTextValue("Mods.Example." + k);
    void Other() {
      Language.GetText("Mods.Other.Name");
      Language.GetText("ItemName.IronskinPotion");
      Language.GetTextValue("Mods.Example.Runtime");
      Language.GetOrRegister("Mods.Example.Runtime", () => "default");
      Language.GetTextValue("${key}");
    }
  }`,
    "Localization/de-DE.hjson": translations,
  },
  ({ errors }) => {
    assert.equal(errors.length, 1);
    assert.match(errors[0], /Call.cs:2.*Mods\.Example\.Bad/);
  },
);

check(
  "missing item and buff display names are warnings, not texture errors",
  {
    "Content.cs": `class ExampleItem : ModItem { public override string Texture => "Terraria/Images/Item_1"; }
  class ExampleBuff : ModBuff {}
  abstract class Base : ModItem {}
  class Custom : ModBuff { public override string Name => "Different"; }`,
  },
  ({ errors, warnings }) => {
    assert.deepEqual(errors, []);
    assert.equal(warnings.length, 2);
    assert.match(warnings.join(" "), /Items\.ExampleItem\.DisplayName/);
    assert.match(warnings.join(" "), /Buffs\.ExampleBuff\.DisplayName/);
  },
);

check(
  "absent Chinese file permits fallback with a warning",
  {
    "Localization/en-US.hjson": translations,
  },
  ({ errors, warnings }) => {
    assert.deepEqual(errors, []);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /zh-Hans.*missing key.*Activated/);
  },
);

check(
  "report missing translations and placeholder mismatches across layouts",
  {
    "Localization/en-US.hjson": JSON.stringify({
      [key]: "{0} {1}",
      [messages + ".Extra"]: "x",
    }),
    "Localization/zh-Hans_Mods.Example.Messages.hjson": 'Activated: "Hi {0}"',
  },
  ({ errors, warnings }) => {
    assert.deepEqual(errors, []);
    assert.equal(warnings.length, 2);
    assert.match(
      warnings.join(" "),
      /placeholder mismatch Mods\.Example\.Messages\.Activated/,
    );
    assert.match(
      warnings.join(" "),
      /missing key Mods\.Example\.Messages\.Extra/,
    );
  },
);

check(
  "nonlocalized HJSON cannot satisfy a game lookup",
  {
    "Data/config.hjson": translations,
    "Read.cs": `class A { string Get() => Language.GetTextValue("${key}"); }`,
  },
  ({ errors }) => assert.equal(errors.length, 1),
);

check(
  "resolve local constant keys but not runtime expressions",
  {
    "Keys.cs":
      'static class Keys { public const string Name = "Mods.Example." + "Missing"; }',
    "Read.cs": `class Content {
    string Get() => Language.GetTextValue(Keys.Name);
    string Dynamic(string id) => Language.GetTextValue("Mods.Example." + id);
  }`,
  },
  ({ errors }) => {
    assert.equal(errors.length, 1);
    assert.match(errors[0], /Read.cs:2.*Mods\.Example\.Missing/);
  },
);

check(
  "allow runtime defaults and an explicit existence check",
  {
    "Read.cs": `class Content : ModItem {
    public override string Texture => "Terraria/Images/Item_1";
    void Load(){
      Mod.GetLocalization("Messages.Runtime", () => "runtime value");
      Language.GetTextValue("Mods.Example.Messages.Runtime");
      if (Language.Exists("Mods.Example.Optional"))
          Language.GetTextValue("Mods.Example.Optional");
      Language.GetText("Mods.Example.Items.Content.DisplayName");
    }
  }`,
  },
  ({ errors, warnings }) => {
    assert.deepEqual(errors, []);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /missing display name/);
  },
);

check(
  "recognize a locale typo at the mod root and preserve non-language data",
  {
    "en_US.hjson": translations,
    "Data/inventory.hjson": translations,
  },
  ({ errors }) => {
    assert.equal(errors.length, 1);
    assert.match(errors[0], /en_US/);
  },
);

test(
  "validate_mod rejects broken localization before building and invalidates the previous receipt",
  { skip: !tml },
  async (t) => {
    const cwd = mkdtempSync(join(tmpdir(), "loc-tool-"));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    const modDir = "your_mods/test";
    const src = join(cwd, modDir, "src", "Example");
    const dir = join(cwd, modDir, "obj", "validation");
    const receipt = join(dir, "current.json");
    mkdirSync(dir, { recursive: true });
    mkdirSync(join(src, "Localization"), { recursive: true });
    writeFileSync(receipt, JSON.stringify({ ok: true, artifact: "old.tmod" }));
    writeFileSync(
      join(cwd, ".gamer-agent.local.json"),
      JSON.stringify({ tmlDir: tml, tmlAssembly: join(tml, "tModLoader.dll") }),
    );
    writeFileSync(join(src, "build.txt"), "version = 1.0");
    writeFileSync(join(src, "Localization", "en_US.hjson"), translations);
    writeFileSync(
      join(src, "Localization", "zh-Hans_Mods.Example.hjson"),
      translations,
    );
    writeFileSync(
      join(src, "Read.cs"),
      'class A { string Get() => Language.GetTextValue("Mods.Example.Missing"); }',
    );
    let tool;
    register({
      registerTool(t) {
        tool = t;
      },
    });
    const { content, details } = await tool.execute(
      "test",
      { modDir },
      undefined,
      undefined,
      { cwd },
    );
    assert.equal(details.ok, false);
    const text = content[0].text;
    assert.match(text, /^FAIL:/);
    assert.match(text, /en_US.hjson/);
    assert.match(text, /duplicate localization prefix/);
    assert.match(text, /Read.cs:1.*Mods.Example.Missing/);
    const current = JSON.parse(readFileSync(receipt, "utf8"));
    assert.equal(current.ok, false);
    assert.equal(current.artifact, undefined);
    assert.deepEqual(readdirSync(dir), ["current.json"]);
  },
);
