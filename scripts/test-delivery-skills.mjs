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

test("General delivery links the PNG and summary", () => {
  const reply = section("how-to-speak", "Deliver finished art");
  const example = reply.match(/```md\s+([\s\S]*?)```/)[1];
  const targets = [
    ["[Finished PNG]", "<finished_png_path>"],
    ["[Mod Page]", "<summary_path>"],
  ];
  assert.deepEqual(
    example.trim().split(/\s*\r?\n\s*/),
    targets.map(([label, path]) => label + "(" + path + ")"),
  );
  for (const [, path] of targets)
    assert.ok(reply.includes("| `" + path + "` |"));
  assert.match(
    reply,
    /If the art tool returns an Art Card, share it with the finished PNG\./,
  );
  assert.doesNotMatch(skill("how-to-speak"), /design_card_path|"preview":"item"/i);
  assert.match(reply, /Omit missing entries/);
  assert.doesNotMatch(reply, /<preview_path>/);
});

test("Delivery traces final textures and excludes unused alternatives", () => {
  const delivery = skill("mod-creator");
  assert.match(delivery, /final texture.*pack.*C# source/);
  assert.match(delivery, /finished PNG and any returned Art Card/);
  for (const name of ["2d-art", "how-to-speak"])
    assert.ok(delivery.includes("](../" + name + "/SKILL.md)"));
  const art = section("2d-art", "Integrate and test");
  assert.ok(art.includes("](../2d-item/SKILL.md)"));
  assert.doesNotMatch(art, /items\[0\]\.png/);
  assert.match(art, /only the files returned for the selected design/);
  const page = section("mod-page", "Finished mod summary");
  assert.match(page, /Embed each final preview as an image data URL/);
  for (const name of ["2d-static", "2d-art", "mod-page"])
    assert.doesNotMatch(skill(name), /Art Card|design_card_path|"preview":"item"/i);
});

test("Item card instructions close the item skill", () => {
  const art = skill("2d-item");
  const title = "Deliver the design card";
  assert.equal(art.match(/^## .+$/gm).at(-1), "## " + title);
  assert.doesNotMatch(art.split("## " + title)[0], /Art Card|"action":"preview"/i);
  const delivery = section("2d-item", title);
  assert.match(delivery, /Share the returned Art Card and finished PNG links with the player/);
  for (const name of ["2d-item", "how-to-speak"])
    assert.doesNotMatch(
      skill(name),
      /next assistant message|before making further tool calls|before starting the next item/i,
    );
  const stem = "your_mods/star/.preview/star_v1";
  assert.ok(delivery.includes(`[Art Card](${stem}.modpage.html)\n\n[Finished PNG](${stem}.png)`));
});

test("the item skill connects vanilla extraction, food and bound cards", () => {
  const art = skill("2d-item");
  assert.match(art, /Direct reuse of an unchanged vanilla texture requires no Art Card/);
  assert.match(art, /Check the finished icon and Art Card against the player's requested design/);
  const food = section("2d-item", "Item as food in the game");
  assert.match(food, /rows do not play in sequence/);
  assert.match(food, /Top .*Inventory and world drops.*bottom two pixel rows/);
  assert.match(food, /Middle .*player's hand.*Full row/);
  assert.match(food, /Bottom .*food platter.*Full row/);
});

test("item art delegates local effects and uses actual frame timing", () => {
  const art = skill("2d-item");
  assert.match(art, /process_2d_asset/);
  assert.match(art, /"preview"\s*:\s*"item"/);
  assert.match(art, /modder\/assets/);
  assert.doesNotMatch(art, /SetStaticDefaults|RegisterItemAnimation/);
  assert.match(art, /frame count/i);
  assert.match(art, /ticks per frame/i);
});
