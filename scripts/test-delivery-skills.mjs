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

test("A C# vanilla key alone gets a full food check and card", () => {
  const reuse = section("2d-item", "Reuse a vanilla texture");
  assert.match(reuse, /omit the `Terraria\/` prefix/i);
  assert.match(reuse, /action=check.*type for that game view/);
  const key = reuse.match(/`Terraria\/(Images\/Item_4015)`/)[1];
  assert.deepEqual(JSON.parse(reuse.match(/`({.*})`/)[1]), {
    action: "extract",
    source: "vanilla",
    key,
  });
  assert.match(
    reuse,
    /full PNG.*`items\[0\].png` for both `reference` and `source`/,
  );
  assert.match(reuse, /three rows.*type=food/);
  const call = JSON.parse(
    section("2d-item", "Food states").match(/```json\s+({.*})/)[1],
  );
  assert.equal(call.type, "food");
  assert.equal(call.action, "check");
  for (const path of [call.reference, call.source])
    assert.ok(skill("2d-item").includes("| `" + path + "` |"));
});

test("Static item recolors and fallback checks produce item cards", () => {
  const text = section("2d-item", "Static item");
  const calls = [...text.matchAll(/```json\s+({.*})/g)].map((m) =>
    JSON.parse(m[1]),
  );
  assert.deepEqual(
    calls.find((c) => c.action === "recolor"),
    {
      action: "recolor",
      type: "item",
      modDir: "your_mods/<mod_directory_name>",
      reference: "<reference_png>",
      name: "<item_name>",
      mode: "hue",
      targetColor: "#3366ff",
    },
  );
  assert.match(text, /Keep `type=item`.*color settings/);
  assert.match(text, /item card is missing.*action=check.*finished PNG/);
  const check = calls.find((c) => c.action === "check");
  assert.equal(check.type, "item");
  assert.equal(check.source, "<finished_png>");
});
