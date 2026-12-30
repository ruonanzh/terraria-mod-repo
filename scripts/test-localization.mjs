import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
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

test("the pack guides cover lookup, a shared parameter, multi-track replacement and listening", () => {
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
  assert.match(music, /Music_6\.ogg/);
  assert.match(music, /\[1, 18\]/);
  assert.match(music, /\]\(your_mods\/.*\/pack\/Content\/Music\/Music_1\.ogg\)/);
});
