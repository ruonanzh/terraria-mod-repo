import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const skill = (name) =>
  readFileSync(
    new URL("../.pi/skills/" + name + "/SKILL.md", import.meta.url),
    "utf8",
  );
const section = (name, title) =>
  skill(name)
    .split("## " + title)[1]
    .split("\n## ")[0];

test("Final chat example sends the preview and three separate links again", () => {
  const reply = section("how-to-speak", "Deliver finished art");
  const example = reply.match(/```md\s+([\s\S]*?)```/)[1];
  const targets = [
    ["![Preview]", "<preview_path>"],
    ["[Art Card]", "<design_card_path>"],
    ["[Finished PNG]", "<finished_png_path>"],
    ["[Mod Page]", "<summary_path>"],
  ];
  assert.deepEqual(
    example.trim().split(/\s*\r?\n\s*/),
    targets.map(([label, path]) => label + "(" + path + ")"),
  );
  for (const [, path] of targets)
    assert.ok(reply.includes("| `" + path + "` |"));
  assert.match(reply, /final reply.*proposal/i);
  assert.match(reply, /animation preview.*available/i);
});

test("Delivery traces final textures and excludes unused alternatives", () => {
  const delivery = section("mod-creator", "Test before delivery");
  assert.match(delivery, /final texture.*vanilla key in C#/);
  for (const name of ["2d-art", "how-to-speak"])
    assert.ok(delivery.includes("](../" + name + "/SKILL.md)"));
  const art = section("2d-art", "Integrate and test");
  assert.ok(art.includes("](../2d-item/SKILL.md)"));
  assert.doesNotMatch(art, /items\[0\]\.png/);
  assert.match(art, /Exclude cards for unused alternatives/);
  const page = section("mod-page", "Finished mod summary");
  assert.match(page, /Embed each final preview as an image data URL/);
  assert.match(page, /In chat.*Art Card.*finished PNG.*separately/);
});

test("the item skill connects vanilla extraction, food and bound cards", () => {
  const art = skill("2d-item");
  assert.match(art, /For a vanilla binding, extract the matching PNG first/);
  assert.match(
    art,
    /After validation, use the Art Card for the bound item texture/,
  );
  assert.match(
    section("2d-item", "Food states"),
    /inventory icon, held food and plated food/,
  );
});

test("item art delegates local effects and uses actual frame timing", () => {
  const art = skill("2d-item");
  assert.match(art, /process_2d_asset/);
  assert.match(art, /DrawAnimationVertical\(ticksPerFrame, frames\)/);
  assert.match(art, /Send the preview and item card link/);
});
