import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  desktopCsc,
  desktopDotnet,
  desktopEnv,
} from "../.pi/lib/desktop-dotnet.ts";

// Include only test text, in the same embedded resource format as Terraria.exe.
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "Terraria text "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const dotnet = desktopDotnet();
  const run = (args) =>
    execFileSync(dotnet, args, {
      cwd,
      env: desktopEnv(dotnet),
      windowsHide: true,
      encoding: "utf8",
    });
  const [, version, root] = run(["--list-runtimes"]).match(
    /^Microsoft\.NETCore\.App (10\.[\d.]+) \[(.+)\]$/m,
  );
  const embed = (name, entries) => {
    writeFileSync(join(cwd, name), JSON.stringify(entries));
    return "-resource:" + name + ",Terraria.Localization.Content." + name;
  };
  const gameAssembly = join(cwd, "Terraria.exe");
  writeFileSync(join(cwd, "Game.cs"), "class Game {}");
  run([
    desktopCsc(),
    "-noconfig",
    "-nologo",
    "-nostdlib+",
    "-target:library",
    "-r:" + join(root, version, "System.Private.CoreLib.dll"),
    "-out:" + gameAssembly,
    embed("en-US.json", {
      UI: {
        Help: "Help",
        Zoom: "{$UI.Label}",
        Label: "Zoom",
        Count: "{0} for {Name}",
        "A.B.": "Dotted",
      },
    }),
    embed("en-US.Items.json", {
      ItemName: Object.fromEntries(
        Array.from({ length: 13 }, (_, i) => ["Gem" + i, "Sample " + i]),
      ),
    }),
    embed("zh-Hans.json", {
      UI: { Label: "Z", Zoom: "{$UI.Label}", ZoomMore: "Zoom!" },
    }),
    embed("de-DE.json", { Prefix: { Bright$Plural: "Helle" } }),
    "Game.cs",
  ]);
  const dist = "tools/xnb-reader/dist";
  cpSync(dist, join(cwd, dist), { recursive: true });
  writeFileSync(
    join(cwd, ".gamer-agent.local.json"),
    JSON.stringify({ gameAssembly }),
  );
  return cwd;
}

async function tool(cwd) {
  const { default: register } =
    await import("../.pi/extensions/find-game-text.ts");
  let text;
  register({
    registerTool(t) {
      text = t;
    },
  });
  assert.equal(text.name, "find_game_text");
  return async (query, language, offset) =>
    (
      await text.execute(
        "test",
        { query, language, offset },
        undefined,
        undefined,
        { cwd },
      )
    ).content[0].text;
}

test("unbound text search uses exact keys, text, then paginated partial matches", async (t) => {
  const cwd = fixture(t);
  const find = await tool(cwd);
  const before = readdirSync(cwd);
  const name = await find("UI.Zoom");
  assert.match(name, /^PASS: 1 match in en-US, zh-Hans\./);
  assert.match(name, /en-US: Zoom/);
  assert.match(name, /zh-Hans: Z/);
  assert.match(name, /Raw \(zh-Hans\): \{\$UI.Label\}/);
  assert.match(
    await find("Zoom", "en-US"),
    /^PASS: 2 matches[^]*UI.Label[^]*UI.Zoom/,
  );
  assert.match(
    await find("Dotted", "zh-Hans"),
    /UI.A.B.\nzh-Hans \(fallback: en-US\): Dotted/,
  );
  assert.match(await find("Helle", "de-DE"), /Prefix.Bright\$Plural/);
  assert.match(await find("Sample 1"), /^PASS: 1 match /);
  const first = await find("sample");
  assert.match(first, /^PASS: 13 matches /);
  assert.equal(first.match(/\nItemName\./g).length, 10);
  assert.match(first, /next_offset: 10$/);
  const second = await find("sample", undefined, 10);
  assert.doesNotMatch(second, /next_offset/);
  assert.equal(new Set((first + second).match(/ItemName\.Gem\d+/g)).size, 13);
  assert.match(await find("missing"), /^PASS: 0 matches /);
  assert.match(await find("x", "unknown"), /^FAIL: .*unknown.*\nNEXT: .*en-US/);
  await assert.rejects(find(" "), /INVALID_ARGUMENT/);
  await assert.rejects(find("x", undefined, -1), /INVALID_ARGUMENT/);
  assert.deepEqual(readdirSync(cwd), before);
  rmSync(join(cwd, "tools/xnb-reader/dist/reader.dll"));
  assert.match(await find("Zoom"), /^FAIL: .*XNB Reader.*\nNEXT:/);
});

test("text checks distinguish replacement risks from unsupported optional checks", async (t) => {
  const cwd = fixture(t);
  const { checkPackText } = await import("../.pi/lib/game-text.ts");
  const check = (data, lang = "zh-Hans") =>
    checkPackText(cwd, [
      { path: "Content/Localization/" + lang + ".json", data },
    ]);
  for (const invalid of [[], { ItemName: "flat" }, { UI: { Zoom: [] } }])
    await assert.rejects(check(invalid), /Expected a JSON object/);
  const ok = await check(
    {
      UI: {
        Count: "{Name} {0} {0}",
        Help: "Hi",
        "A.B.": "A",
        Zoom: "{$UI.Label}",
      },
      Prefix: { Any$Plural: "Plural" },
    },
    "zh-Hans.Items",
  );
  assert.deepEqual(ok.warnings, []);
  assert.deepEqual(ok.notes, []);
  assert.ok(ok.summary.some((s) => s.includes("zh-Hans")));
  const mismatch = await check({ UI: { Count: "{0} {1}", Unknown: "Text" } });
  assert.equal(mismatch.warnings.length, 3);
  assert.match(mismatch.warnings.join("\n"), /Unknown text key UI.Unknown/);
  assert.match(mismatch.warnings.join("\n"), /Missing placeholder \{Name\}/);
  assert.match(mismatch.warnings.join("\n"), /Unexpected placeholder \{1\}/);
  assert.match(
    (await check({}, "unused")).warnings.join(""),
    /No matching game language/,
  );
  rmSync(join(cwd, "tools/xnb-reader/dist/reader.dll"));
  assert.match(
    (await check({ UI: { Zoom: "Hi" } })).notes.join(""),
    /Only JSON structure/,
  );
});
