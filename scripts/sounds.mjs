// LegacySoundPlayer.LoadAll and PlaySound, Terraria 1.4.6.2.
// Keep the first group for shared files and keep every SoundID name.
export function soundRows(paths, { soundTypes, soundStyles }) {
  const files = new Map(
    paths
      .filter((p) => p.endsWith(".xnb"))
      .map((p) => p.slice(0, -4).replaceAll("\\", "/"))
      .sort()
      .map((file) => [file, { names: [], group: "" }]),
  );
  function add(name, file, group = name) {
    const entry = files.get(file);
    if (!entry || !name) return;
    entry.names.push(name);
    entry.group ||= group;
  }
  function variants(name, prefix, ids, group = name) {
    for (const id of ids) add(name, prefix + "_" + id, group);
  }

  for (const name of [
    "Camera",
    "Chat",
    "Coins",
    "Drown",
    "Grab",
    "Grass",
    "MaxMana",
    "Pixie",
    "Run",
    "Shatter",
    "Unlock",
  ])
    add(name, name);
  add("DoorOpen", "Door_Opened");
  add("DoorClosed", "Door_Closed");
  add("DoubleJump", "Double_Jump");
  add("MenuClose", "Menu_Close");
  add("MenuOpen", "Menu_Open");
  add("MenuTick", "Menu_Tick");
  add("PlayerKilled", "Player_Killed");
  add("Mech", "Mech_0");
  add("Waterfall", "Liquid_0");
  add("Lavafall", "Liquid_1");
  add("ResearchComplete", "Research_0");
  variants("Research", "Research", [1, 2, 3]);
  variants("CoinPickup", "Coin", [0, 1, 2, 3, 4]);
  variants("Thunder", "Thunder", [0, 1, 2, 3, 4, 5]);
  variants("Dig", "Dig", [0, 1, 2]);
  variants("Tink", "Tink", [0, 1, 2]);
  variants("Meowmere", "Item", [57, 58]);
  const hits = { PlayerHit: "Player_Hit", FemaleHit: "Female_Hit" };
  for (const [name, prefix] of Object.entries(hits))
    variants(name, prefix, [0, 1, 2]);

  // The caller selects the style. Gore.Update picks one of two dry drips.
  variants("Drip", "Drip", [0, 1]);
  add("Drip", "Drip_2", "Drip_2");
  for (let i = 0; i < 6; ++i) add("Splash", "Splash_" + i, "Splash_" + i);
  for (let i = 0; i < 3; ++i) {
    add("Roar", "Roar_" + i, "Roar_" + i);
    add("ForceRoar", "Roar_" + i);
  }

  // The Zombie array also supplies animal calls, including rare variants.
  variants("ZombieMoan", "Zombie", [0, 1, 2]);
  variants("ZombieMoan", "Zombie", [7], "Zombie_7");
  variants("ZombieMoan", "Zombie", [21, 22, 23], "Zombie_21");
  for (const [name, ids] of Object.entries({
    Mummy: [3, 4],
    Duck: [10, 11, 12],
    Frog: [13],
    Bird: [14, 16, 17, 18, 19],
    Critter: [15],
    Seagull: [106, 107, 108],
    Dolphin: [109],
    Owl: [110, 111, 112, 113, 114],
    QueenSlime: [115, 116, 117],
    Cockatiel: [118, 119, 120],
    Clown: [121, 122, 123],
    Macaw: [126, 127, 128],
    Toucan: [129, 130],
  }))
    variants(name, "Zombie", ids);
  // NPC.IdleSounds and other NPC and projectile calls to PlaySound(29).
  // Label each set of alternatives by the first style in that set.
  // prettier-ignore
  for (const ids of [
    [6], [7], [8], [9], [20], [24, 25], [26, 27, 28, 29], [30, 31], [32], [33],
    [34, 35], [36, 37], [38, 39, 40], [41, 42, 43], [44, 45, 46], [47],
    [48, 49], [50, 51, 52], [53, 54], [55, 56], [57, 58], [59, 60], [61, 62],
    [63, 64, 65], [66, 67, 68], [69, 70, 71, 72], [73], [74, 75, 76, 77],
    [78], [79, 80], [81, 82, 83], [84, 85], [86], [88, 89, 90, 91], [92],
    [93, 94, 95, 96, 97, 98, 99], [100], [102], [103], [104], [105], [124], [125],
  ]) variants("Zombie", "Zombie", ids, "Zombie_" + ids[0]);

  for (const { name, type, style, custom } of soundStyles) {
    if (custom) {
      add(
        name,
        "Custom/" + custom,
        custom === "player_hit_balloon" ? "Balloon" : name,
      );
    } else if (type === "Item") {
      variants(name, "Item", style === 1 ? [1, 18, 19] : [style]);
    } else if (type === "NPCHit") add(name, "NPC_Hit_" + style);
    else if (type === "NPCKilled") add(name, "NPC_Killed_" + style);
    else if (hits[type]) variants(name, hits[type], [0, 1, 2]);
  }
  add("MoonLord", "NPC_Killed_10");
  // Guitar chords (47..52) and drum sounds (53..62) reuse item sounds.
  for (let id = 47; id <= 62; ++id)
    add(soundTypes[id], "Item_" + (133 + id - 47));

  return [...files].flatMap(([file, { names, group }]) =>
    (names.length ? names : [""]).map((name) => ({
      name,
      key: "Sounds/" + file,
      group,
    })),
  );
}
