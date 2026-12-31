import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const skill = (name) =>
  readFileSync(
    new URL("../.pi/skills/" + name + "/SKILL.md", import.meta.url),
    "utf8",
  );
const markdownExamples = (text) =>
  [...text.matchAll(/^```(?:md|markdown)\r?\n([\s\S]*?)\r?\n```/gm)].map(m => m[1]);

test("General delivery shows an inline preview, Art Card, finished PNG and summary together", () => {
  const reply = skill("how-to-speak");
  assert.ok(markdownExamples(reply).some(example => {
    const stem = example.match(/!\[.*?\]\((your_mods\/[^)]+)\.preview\.png\)/)?.[1];
    return stem && example.includes("[Art Card](" + stem + ".modpage.html)") &&
      /\[Finished PNG\]\(your_mods\/[^)]+\.png\)/.test(example) &&
      /\[Mod Page\]\(your_mods\/[^)]+\.modpage\.html\)/.test(example);
  }));
  assert.match(reply, /skip files that do not exist/i);
  assert.doesNotMatch(reply, /design_card_path|"preview":"item"|<preview_path>/i);
});

test("Delivery traces final textures and excludes unused alternatives", () => {
  const delivery = skill("mod-creator");
  assert.match(delivery, /final texture.*pack.*C# source/);
  assert.match(delivery, /finished PNG and any returned Art Card/);
  for (const name of ["2d-art", "how-to-speak"])
    assert.ok(delivery.includes("](../" + name + "/SKILL.md)"));
  const art = skill("2d-art");
  assert.ok(art.includes("](../2d-item/SKILL.md)"));
  assert.doesNotMatch(art, /items\[0\]\.png/);
  assert.match(art, /selected PNG.*packag/i);
  assert.match(skill("mod-page"), /preview.*image data URL/i);
  for (const name of ["2d-static", "2d-art", "mod-page"])
    assert.doesNotMatch(skill(name), /design_card_path|"preview":"item"/i);
});

test("Item delivery pairs links from the same revision and allows batch delivery", () => {
  const art = skill("2d-item");
  assert.ok(markdownExamples(art).some(example => {
    const stem = example.match(/\]\((your_mods\/[^)]+)\.modpage\.html\)/)?.[1];
    return stem && example.includes("](" + stem + ".png)");
  }));
  for (const name of ["2d-item", "how-to-speak"])
    assert.doesNotMatch(
      skill(name),
      /next assistant message|before making further tool calls|before starting the next item/i,
    );
});

test("Art Card feedback produces a new preview while the original card remains available", () => {
  const page = skill("mod-page");
  assert.match(page, /Art Card[\s\S]*preview_2d_asset/);
  assert.match(page, /(?:keep|preserve).*(?:previous|original).*card/i);
  assert.match(page, /new.*card.*PNG.*link/i);
});

test("the item skill connects vanilla extraction, food and bound cards", () => {
  const art = skill("2d-item");
  assert.match(art, /unchanged vanilla.*no Art Card/i);
  assert.match(art, /icon.*Art Card.*design/i);
  assert.match(art, /rows do not play in sequence/i);
  assert.match(art, /Top .*Inventory.*world.*bottom two/i);
  assert.match(art, /Middle .*hand.*Full row/i);
  assert.match(art, /Bottom .*platter.*Full row/i);
});

test("item art delegates local effects and uses actual frame timing", () => {
  const art = skill("2d-item");
  assert.match(art, /process_2d_asset/);
  assert.match(art, /preview_2d_asset/);
  assert.match(art, /modder\/assets/);
  assert.doesNotMatch(art, /SetStaticDefaults|RegisterItemAnimation/);
  assert.match(art, /original frame (?:layout|count)/i);
  assert.match(art, /Terraria.*(?:timing|playback speed)/i);
});
