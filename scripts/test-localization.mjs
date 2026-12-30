import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
test("pack localization uses the actual menu example and checks an unchanged key",()=>{
  const page=readFileSync(".pi/skills/localization/SKILL.md","utf8");
  const sample=JSON.parse(readFileSync("reference/example_mod/resource_pack/pack/Content/Localization/en-US.json","utf8"));
  assert.equal(sample.UI.ResourcePacks,"My Resource Packs");
  assert.equal(sample.UI.Workshop, undefined);
  assert.match(page, /en-US\.json/);
  assert.match(page, /validate_mod/);
  assert.match(page, /approved client test.*unchanged label/i);
  assert.doesNotMatch(page,/HJSON|Mods\./);
});

test("the pack guides cover lookup, a shared parameter and listening", () => {
  const read = name => readFileSync(".pi/skills/" + name + "/SKILL.md", "utf8");
  const text = read("localization");
  const music = read("music");
  for (const guide of ["localization", "music"]) assert.ok(read("mod-creator").includes("../" + guide + "/SKILL.md"));
  const calls = [...text.matchAll(/^`find_game_text`\s*```json\s*([\s\S]*?)```/gm)].map(m => JSON.parse(m[1]));
  assert.ok(calls.some(p => p.query && !p.language));
  assert.ok(calls.some(p => p.language === "zh-Hant"));
  const labels = JSON.parse(text.match(/\x60{3}text\s*([\s\S]*?)\x60{3}/)[1]);
  assert.ok(labels.ItemName.FallenStar);
  assert.match(labels.CommonItemTooltip.UsesMana, /\{0\}/);
  assert.match(music, /music\.tsv/);
  assert.match(music, /\]\(your_mods\/.*\/pack\/Content\/Music\/Music_1\.ogg\)/);
});

test("music examples copy the original attachments to the requested tracks", t => {
  const cwd = mkdtempSync(join(tmpdir(), "music examples "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const guide = readFileSync(".pi/skills/music/SKILL.md", "utf8");
  const urls = {};
  for (const ext of ["mp3", "ogg", "wav"]) {
    const path = join(cwd, "recording #1." + ext);
    writeFileSync(path, ext);
    urls[ext] = pathToFileURL(path).href;
  }
  for (const [, example] of guide.matchAll(/^```js\r?\n([\s\S]*?)^```/gm)) {
    const script = example.replace(/<player_(\w+)_url>/g, (_, ext) => urls[ext]);
    execFileSync(process.execPath, ["--input-type=module", "-e", script], { cwd });
  }
  const tracks = {
    title: { 6: "mp3" },
    forest: { 1: "ogg", 18: "ogg" },
    adventure: { 4: "mp3", 31: "mp3", 104: "wav" },
  };
  for (const [mod, files] of Object.entries(tracks)) {
    for (const [id, ext] of Object.entries(files)) {
      const file = join(cwd, "your_mods", mod, "pack/Content/Music", `Music_${id}.${ext}`);
      assert.equal(readFileSync(file, "utf8"), ext);
    }
  }
});
