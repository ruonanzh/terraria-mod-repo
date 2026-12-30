import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { soundRows } from "./sounds.mjs";

const read = (file) =>
  readFileSync(
    new URL("../docs/game-data/" + file, import.meta.url),
    "utf8",
  ).replaceAll("\r\n", "\n");
const manifest = JSON.parse(read("manifest.json"));

test("the exporter keeps unrecognized files, normalizes separators and omits absent variants", () => {
  const data = {
    soundTypes: {},
    soundStyles: [{ name: "BombFuse", custom: "fuse" }],
  };
  const paths = ["Unknown.xnb", "Custom", "Dig_2.xnb", "Custom\\fuse.xnb"];
  const expected = [
    { name: "BombFuse", key: "Sounds/Custom/fuse", group: "BombFuse" },
    { name: "Dig", key: "Sounds/Dig_2", group: "Dig" },
    { name: "", key: "Sounds/Unknown", group: "" },
  ];
  assert.deepEqual(soundRows(paths, data), expected);
  assert.deepEqual(
    soundRows(["Custom/fuse.xnb", "Dig_2.xnb", "Unknown.xnb"], data),
    expected,
  );
});

test("sound rows cover the vanilla files and match the table manifest", () => {
  const text = read("sounds.tsv");
  const [header, ...lines] = text.split("\n");
  assert.equal(header, "name\tkey\tgroup");
  assert.equal(lines.pop(), "");
  assert.deepEqual(manifest.tables.sounds, {
    rows: lines.length,
    sha256: createHash("sha256").update(text).digest("hex"),
  });
  assert.equal(new Set(lines).size, lines.length);
  const keys = new Set();
  for (const line of lines) {
    const fields = line.split("\t");
    assert.equal(fields.length, 3, line);
    assert.ok(fields[1].startsWith("Sounds/"));
    assert.doesNotMatch(fields[1], /\\|\.xnb$/i);
    keys.add(fields[1]);
  }
  if (manifest.build === "27049944") {
    assert.equal(keys.size, 863);
    assert.ok(lines.includes("\tSounds/Item_200\t"));
  }
});

test("sound names identify variants and distinct events that share a file", () => {
  const rows = read("sounds.tsv")
    .split("\n")
    .slice(1, -1)
    .map((line) => line.split("\t"));
  const sounds = (name) =>
    rows
      .filter(([event]) => event === name)
      .map(([, key, group]) => [key, group]);
  assert.deepEqual(sounds("Chat"), [["Sounds/Chat", "Chat"]]);
  assert.deepEqual(
    sounds("Dig"),
    [0, 1, 2].map((i) => ["Sounds/Dig_" + i, "Dig"]),
  );
  assert.deepEqual(
    sounds("Item1"),
    [1, 18, 19].map((i) => ["Sounds/Item_" + i, "Item1"]),
  );
  assert.deepEqual(sounds("Item18"), [["Sounds/Item_18", "Item1"]]);
  assert.deepEqual(sounds("BalloonHurt"), [
    ["Sounds/Custom/player_hit_balloon", "Balloon"],
  ]);
  assert.deepEqual(sounds("BalloonDeath"), sounds("BalloonHurt"));
  assert.deepEqual(sounds("LeafBlower"), [["Sounds/Item_34", "Item34"]]);
  assert.deepEqual(sounds("FoxparksFlame"), sounds("LeafBlower"));
  assert.equal(sounds("DD2_BetsyFireballImpact").length, 3);
  assert.deepEqual(
    sounds("DD2_BetsysWrathImpact"),
    sounds("DD2_BetsyFireballImpact"),
  );
  assert.deepEqual(sounds("ResearchComplete"), [
    ["Sounds/Research_0", "ResearchComplete"],
  ]);
  assert.deepEqual(
    sounds("Research"),
    [1, 2, 3].map((i) => ["Sounds/Research_" + i, "Research"]),
  );
  assert.deepEqual(
    sounds("Duck"),
    [10, 11, 12].map((i) => ["Sounds/Zombie_" + i, "Duck"]),
  );
  assert.deepEqual(sounds("MoonLord"), [
    ["Sounds/NPC_Killed_10", "NPCDeath10"],
  ]);
  assert.deepEqual(sounds("GuitarC"), [["Sounds/Item_133", "Item133"]]);
  assert.deepEqual(sounds("DrumFloorTom"), [["Sounds/Item_148", "Item148"]]);
  const group = (key) => rows.find(([, k]) => k === "Sounds/" + key)[2];
  assert.equal(group("Zombie_24"), group("Zombie_25"));
  assert.notEqual(group("Zombie_24"), group("Zombie_26"));
  assert.notEqual(group("Splash_0"), group("Splash_1"));
});
