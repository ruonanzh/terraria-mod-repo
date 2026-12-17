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

test("Final chat example links the available card, PNG and summary", () => {
  const reply = section("how-to-speak", "Deliver finished art");
  const example = reply.match(/```md\s+([\s\S]*?)```/)[1];
  const targets = [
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
  assert.match(reply, /Omit missing entries/);
  assert.doesNotMatch(reply, /<preview_path>/);
});

test("Delivery traces final textures and excludes unused alternatives", () => {
  const delivery = section("mod-creator", "Test before delivery");
  assert.match(delivery, /final texture.*vanilla key in C#/);
  for (const name of ["2d-art", "how-to-speak"])
    assert.ok(delivery.includes("](../" + name + "/SKILL.md)"));
  const art = section("2d-art", "Integrate and test");
  assert.ok(art.includes("](../2d-item/SKILL.md)"));
  assert.doesNotMatch(art, /items\[0\]\.png/);
  assert.match(art, /only the files returned for the selected design/);
  const page = section("mod-page", "Finished mod summary");
  assert.match(page, /Embed each final preview as an image data URL/);
  assert.match(
    page,
    /When an art tool returns an Art Card.*finished PNG.*separately/,
  );
});

test("the item skill connects vanilla extraction, food and bound cards", () => {
  const art = skill("2d-item");
  assert.match(art, /Direct reuse of a vanilla texture requires no Art Card/);
  assert.match(art, /When the art tool returns a card/);
  assert.match(
    section("2d-item", "Food states"),
    /inventory icon, held food and plated food/,
  );
});

test("item art delegates local effects and uses actual frame timing", () => {
  const art = skill("2d-item");
  assert.match(art, /process_2d_asset/);
  assert.match(art, /DrawAnimationVertical\(ticksPerFrame, frames\)/);
  assert.match(art, /Share the finished PNG and Art Card/);
});
