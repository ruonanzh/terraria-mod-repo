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
