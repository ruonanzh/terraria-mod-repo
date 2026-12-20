import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("pack localization uses the actual menu example and checks an unchanged key",()=>{
  const page=readFileSync(".pi/skills/localization/SKILL.md","utf8");
  const sample=JSON.parse(readFileSync("reference/example_mod/resource_pack/pack/Content/Localization/en-US.json","utf8"));
  assert.equal(sample.UI.ResourcePacks,"My Resource Packs");
  for(const key of ["UI.ResourcePacks","UI.Workshop","en-US.json","validate_mod"])assert.ok(page.includes(key),key);
  assert.doesNotMatch(page,/HJSON|Mods\./);
});
