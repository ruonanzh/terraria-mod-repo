import { mkdirSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { encodePng } from "../../.pi/lib/art-png.ts";

// Original sample, with one independent change in each negative case.
export function makeCases(root) {
  const png = encodePng({
    width: 16,
    height: 16,
    rgba: Buffer.alloc(16 * 16 * 4, 255),
  });
  for (const name of [
    "clean",
    "repair",
    "missing",
    "case",
    "extension",
    "legacy",
    "version",
    "noTooltip",
    "placeholder",
    "unclosed",
    "truncated",
    "unregistered",
  ]) {
    const dir = join(root, name, "LabClay");
    mkdirSync(join(dir, "Localization"), { recursive: true });
    const put = (path, data) =>
      writeFileSync(join(dir, path), data, { flag: "wx" });
    put(
      "build.txt",
      "displayName = Clay Laboratory\nauthor = Test\nversion = " +
        (name === "version" ? "v1" : "1.0") +
        "\n",
    );
    put(
      "LabClay.cs",
      `using Terraria;
using Terraria.ID;
using Terraria.ModLoader;
namespace LabClay;
public sealed class LabClay : Mod {}
public sealed class Sample : ModItem {
 ${name === "extension" ? 'public override string Texture => "LabClay/Sample.png";' : ""}
 ${name === "legacy" ? 'public override void SetStaticDefaults() { DisplayName.SetDefault("Clay"); }' : ""}
 public override void AddRecipes() {
  Recipe.Create(ItemID.ClayBlock).AddIngredient(ItemID.DirtBlock,7)${name === "unregistered" ? "" : ".Register()"};
 }
}
`,
    );
    if (name !== "missing")
      put(
        name === "case" ? "sample.png" : "Sample.png",
        name === "truncated" ? png.subarray(0, 16) : png,
      );
    if (name === "repair") {
      renameSync(join(dir, "Sample.png"), join(dir, "old"));
      renameSync(join(dir, "old"), join(dir, "Sample.png"));
    }
    const locale = (DisplayName, Tooltip) =>
      JSON.stringify(
        { Mods: { LabClay: { Items: { Sample: { DisplayName, Tooltip } } } } },
        null,
        2,
      );
    put(
      "Localization/en-US.hjson",
      locale("Clay sample", "A small piece of clay"),
    );
    const zh = locale(
      name === "placeholder" ? "Sample clay {0}" : "Sample clay",
      name === "noTooltip" ? undefined : "Small clay piece",
    );
    put(
      "Localization/zh-Hans.hjson",
      name === "unclosed" ? zh.slice(0, -1) : zh,
    );
  }
  return root;
}
