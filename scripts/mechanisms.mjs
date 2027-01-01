// Values from Terraria 1.4.6.2 Wiring.HitWireSingle, GeyserTrap and UpdateMech.
// Select one saved frame per firing direction for Tile 137.
export function mechanisms(items, objects) {
  const rows = [];
  for (const { key, createTile: tileId, placeStyle: style } of items) {
    function add(variant, frameX, frameY, intervalTicks, cooldownTicks) {
      rows.push({ tileId, style, key, variant, frameX, frameY, intervalTicks, cooldownTicks });
    }
    if (tileId === 137) {
      const cooldown = [200, 200, 200, 300, 90, 200][style];
      const frames = style === 3 || style === 4 ? [54, 72, 36, 0] : [0, 18, 36, 72];
      ["Left", "Right", "Up", "Down"].forEach((direction, i) =>
        add(direction, frames[i], style * 18, null, cooldown));
    } else if (tileId === 144) {
      const entry = objects["Terraria/Timers"].styles.find(s => s.style === style);
      add("Off", ...entry.frames[0][0], [60, 180, 300, 30, 15][style], null);
    } else if (tileId === 443) {
      for (const entry of objects["Terraria/GeyserTrap"].styles) {
        const [x, y] = entry.frames[0][0];
        add(x < 72 ? "Up" : "Down", x, y, null, 200);
      }
    } else if (tileId === 424) {
      // Wiring.HitWire and the hammer cycle in Player.
      ["Straight", "TopLeft", "TopRight"].forEach((variant, i) =>
        add(variant, i * 18, 0, null, null));
    }
  }
  return rows.sort((a, b) => a.tileId - b.tileId || a.style - b.style);
}

// Tile 105 styles in Wiring.HitWireSingle. List possible NPCs once, without weights.
const statueNPCs = {
  4: 1, 5: 73, 7: 49, 8: 55, 9: [46, 540], 10: 21, 13: 24, 16: 42,
  18: 67, 23: 63, 27: 85, 28: [74, 297, 298], 30: 6, 35: 2, 42: 58, 50: 65,
  51: [299, 538], 52: 356, 53: 357, 54: [355, 358], 55: [367, 366],
  56: [359, 360], 57: 377, 58: 300, 59: [364, 362], 60: 148, 61: 361,
  62: [487, 486, 485], 63: 164, 64: 86, 65: 490, 66: 82, 67: 449, 68: 167,
  69: 480, 70: 48, 71: [170, 180, 171], 72: 481, 73: 482, 74: 430, 75: 489,
  76: 611, 77: 602, 78: [595, 596, 599, 597, 600, 598], 79: [616, 617],
  80: [671, 672], 81: 673, 82: [674, 675],
};
const statueItems = { 2: 184, 17: 166, 37: 58 };

export function statues(items, npcs) {
  const rows = [];
  for (const { key, createTile: tileId, placeStyle: style } of items) {
    if (tileId !== 105) continue;
    function add(effect, target, cooldownTicks) {
      rows.push({ tileId, style, key, effect, target, cooldownTicks });
    }
    if (statueNPCs[style]) {
      const targets = [].concat(statueNPCs[style]).map(id => npcs.find(n => n.id === id).key);
      add("SpawnNPC", targets.join("|"), 30);
    } else if (statueItems[style]) {
      add("SpawnItem", items.find(i => i.id === statueItems[style]).key, 600);
    } else if (style === 40 || style === 41) {
      add("TeleportNPC", "", 300);
    }
  }
  return rows.sort((a, b) => a.style - b.style);
}
