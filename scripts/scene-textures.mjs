// ItemSlot.Draw and the three PlayerResourceSets implementations select these states.
export function uiTextures(files) {
  const rows = [];
  function add(control, state, file) {
    if (files.has(file)) rows.push({ control, state, key: "Images/" + file });
  }
  add("Inventory", "Default", "Inventory_Back");
  add("Inventory", "First ten slots", "Inventory_Back9");
  add("Inventory", "Favorite", "Inventory_Back10");
  add("Inventory", "New item highlight", "Inventory_Back15");
  add("Inventory", "Trash slot", "Inventory_Back7");
  add("Inventory", "Trash icon", "Trash");
  add("Hotbar", "Default", "Inventory_Back");
  // ItemSlot.Draw sets Back20 first, then Back14 for the active selection.
  add("Hotbar", "Selected", "Inventory_Back14");
  add("Hotbar", "Retained", "Inventory_Back20");
  add("Crafting", "Material highlight", "Inventory_Back14");
  add("Gamepad", "Focus", "Inventory_Back14");
  add("Equipment", "Armor, accessories and dyes", "Inventory_Back13");
  add("Equipment", "Grapple, mount, minecart and pets", "Inventory_Back3");
  add("Health", "Classic", "Heart");
  add("Health", "Classic golden heart", "Heart2");
  add("Mana", "Classic", "Mana");
  for (const file of files.keys()) {
    const [, dir, style, part] = file.split("/");
    if (!file.startsWith("UI/")) continue;
    if (dir === "PlayerResourceSets" && part) {
      const control = /^(Heart|HP)/.test(part) ? "Health" : /^(Star|MP)/.test(part) ? "Mana" : "Resource bar";
      const label = style === "FancyClassic" ? "Fancy" : "Horizontal";
      add(control, label + " " + part.replace(/^(Heart|HP|MP|Star)_/, "").replaceAll("_", " ").toLowerCase(), file);
    } else if (dir === "Minimap" && part) {
      const button = part.replace(/^Minimap(Button_)?/, "").replace("Zoom", "Zoom ");
      add("Minimap", style + " " + button.toLowerCase(), file);
    } else if (dir.startsWith("Cursor_")) {
      add("Cursor", dir === "Cursor_0" ? "Default" : dir.slice(7), file);
    } else if (dir === "WorldCreation" || dir === "WorldGen") {
      add(dir === "WorldCreation" ? "World creation" : "World generation", style, file);
    } else if (/^(Button|Achievement|Settings_|HotbarRadial_)/.test(dir)) {
      add(dir.startsWith("HotbarRadial_") ? "Radial hotbar" : "Menu", dir, file);
    }
  }
  return rows;
}

export function environmentTextures(files, backgrounds) {
  const rows = backgrounds.filter(row => files.has(row.key.slice(7)));
  function add(group, use, file) {
    if (files.has(file)) rows.push({ group, use, key: "Images/" + file });
  }
  add("Sky", "Base", "Background_0");
  add("Sky", "Day", "Sun");
  add("Sky", "Alternate sun", "Sun2");
  add("Sky", "Solar eclipse", "Sun3");
  for (const file of files.keys()) {
    const [name, id] = file.split("_");
    if (name === "Moon") add("Moon " + id, id === "Smiley" ? "Event" : "Phases", file);
    if (name === "Cloud" || name === "Star") add("Sky", name + " " + id, file);
  }
  // Main.CalculateWaterStyle and WaterfallManager use separate numbering.
  const styles = ["Purity", "Lava", "Corruption", "Jungle", "Hallow", "Snow", "Desert",
    "Underground", "Cavern", "Blood Moon", "Crimson", "Honey", "Underground Desert", "Ocean", "Shimmer"];
  const falls = [0, 1, 3, 4, 5, 6, 7, 8, 9, 10, 13, 14, 23, 24, 25];
  styles.forEach((style, id) => {
    add(style, "Water", "Misc/water_" + id);
    add(style, "Liquid", "Liquid_" + id);
    add(style, "Slope", "LiquidSlope_" + id);
    add(style, "Waterfall", "Waterfall_" + falls[id]);
  });
  add("Weather", "Rain", "Rain");
  add("Particles", "Shared sheet", "Dust");
  add("Inferno Potion", "Rotating layers", "FlameRing");
  add("Effects", "Shared sparkle", "Extra_98");
  return rows;
}
