import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { diagnose } from "../.pi/lib/tml-diagnostics.ts";
import generate from "../.pi/extensions/generate-2d-asset.ts";
import processArt from "../.pi/extensions/process-2d-asset.ts";
import validate from "../.pi/extensions/mod-lint.ts";

test("art tools and validation register no chat or delivery hooks", () => {
  const names = [];
  const pi = {
    registerTool(tool) {
      names.push(tool.name);
    },
    on(event) {
      assert.fail("Unexpected delivery hook: " + event);
    },
    sendMessage() {
      assert.fail("Unexpected automatic reply");
    },
  };
  for (const register of [generate, processArt, validate]) register(pi);
  assert.deepEqual(names, [
    "generate_2d_asset",
    "process_2d_asset",
    "validate_mod",
  ]);
});

test(
  "Roslyn scopes item bindings to each class",
  { skip: !process.env.TML_DIAGNOSTIC_DIR },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), "item-bindings-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const src = join(root, "Coast");
    mkdirSync(src);
    writeFileSync(join(src, "build.txt"), "version = 1.0");
    writeFileSync(
      join(src, "Cake.cs"),
      `namespace Coast;
 class Joy : ModBuff { public override string Texture => "Coast/Joy"; }
 class Cake : ModItem {}
 class Disabled : ModItem { public override bool IsLoadingEnabled(Mod mod) => false; public override string Texture => "Coast/Joy"; }
 abstract class Base : ModItem { public override string Texture => "Coast/Base"; }
 class Second : ModItem { string Url => "https://example.com"; public override string Texture => "Coast/SecondImage";
 public const int Ticks=6; public static readonly int Count=8;
 void SetStaticDefaults(){Main.RegisterItemAnimation(Type,new DrawAnimationVertical(Ticks,Count)); ItemID.Sets.AnimatesAsSoul[Type]=true;} }
 class Food : ModItem {public override string Texture => "Terraria/Images/Item_4015"; void SetStaticDefaults(){ItemID.Sets.IsFood[Type]=true;Main.RegisterItemAnimation(Type,new DrawAnimationVertical(int.MaxValue,3));}}
 class Unknown : ModItem { void SetStaticDefaults(){Main.RegisterItemAnimation(Type,new DrawAnimationVertical(GetTicks(),3));} }`,
    );
    const { itemBindings, warnings } = await diagnose(
      src,
      ["Cake.cs", "build.txt", "Cake.png"],
      process.env.TML_DIAGNOSTIC_DIR,
    );
    assert.ok(
      warnings.some((line) => line.includes("missing texture Coast/Joy")),
    );
    assert.deepEqual(itemBindings, [
      { key: "Coast/Cake", kind: "static" },
      {
        key: "Coast/SecondImage",
        kind: "animation",
        ticksPerFrame: 6,
        frames: 8,
        world: true,
      },
      { key: "Terraria/Images/Item_4015", kind: "food" },
    ]);
  },
);
