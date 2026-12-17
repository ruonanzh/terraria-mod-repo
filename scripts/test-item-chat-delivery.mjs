import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import register from "../.pi/extensions/generate-2d-asset.ts";
import { encodePng } from "../.pi/lib/art-png.ts";
import { sha, treeHash, verified } from "../.pi/lib/mod-artifacts.ts";
import { markdownPath } from "../.pi/lib/icon-chat-delivery.ts";

// Adapted from the header-only tModLoader fixture in test-mod-install.mjs.
import { diagnose } from "../.pi/lib/tml-diagnostics.ts";
async function validate(cwd, mod, src, itemBindings) {
  const tmlAssembly = join(cwd, "tModLoader.dll");
  const id = randomUUID();
  const validation = join(mod, "obj", "validation");
  const output = join(validation, id, "save", "Mods");
  const artifact = join(output, "Coast.tmod");
  for (const dir of [output]) mkdirSync(dir, { recursive: true });
  writeFileSync(tmlAssembly, "loader");
  writeFileSync(join(src, "build.txt"), "version = 1.0");
  writeFileSync(
    join(cwd, ".gamer-agent.local.json"),
    JSON.stringify({ tmlDir: cwd, tmlAssembly }),
  );

  // Header-only fixture for readTmod. No compiler or game process.
  const body = Buffer.from("\x05Coast");
  const size = Buffer.alloc(4);
  size.writeUInt32LE(body.length);
  const bytes = Buffer.concat([
    Buffer.from("TMOD\x051.0.0"),
    createHash("sha1").update(body).digest(),
    Buffer.alloc(256),
    size,
    body,
  ]);
  writeFileSync(artifact, bytes);
  writeFileSync(
    join(validation, "current.json"),
    JSON.stringify({
      ok: true,
      id,
      kind: "tml",
      name: "Coast",
      mod,
      artifact,
      tmlDir: cwd,
      loaderHash: sha(tmlAssembly),
      artifactHash: sha(artifact),
      inputHash: treeHash(src),
      itemBindings,
    }),
  );
  return verified(mod);
}
async function fixture(t) {
  const cwd = realpathSync.native(
    mkdtempSync(join(tmpdir(), "item delivery ")),
  );
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/A (#%)",
    mod = join(cwd, modDir),
    src = join(mod, "src/Coast");
  mkdirSync(src, { recursive: true });
  const hooks = new Map();
  let tool,
    session = "one";
  register({
    registerTool(value) {
      tool = value;
    },
    on(name, fn) {
      hooks.set(name, fn);
    },
    sendMessage() {
      assert.fail();
    },
  });
  const ctx = {
    cwd,
    sessionManager: {
      getSessionId: () => session,
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: modDir } },
      ],
    },
  };
  const start = () => hooks.get("agent_start")?.({}, ctx);
  async function settle(text = "Done", extra = {}) {
    const contextMessages = [
      {
        role: "assistant",
        stopReason: "stop",
        content: [{ type: "text", text }],
      },
    ];
    const result = await hooks.get("agent_before_settle")?.(
      {
        outcome: "completed",
        continue: false,
        entries: [],
        context: { contextMessages, llmMessages: contextMessages },
        ...extra,
      },
      ctx,
    );
    assert.ok(!result?.continue);
    return result?.entries ?? [];
  }
  await start();
  async function generate(red) {
    const reference = modDir + "/" + red + ".png",
      rgba = Buffer.alloc(64, 255);
    rgba[0] = red;
    writeFileSync(
      join(cwd, reference),
      encodePng({ width: 4, height: 4, rgba }),
    );
    const { details } = await tool.execute(
      "job" + red,
      { modDir, type: "item", action: "check", source: reference, reference },
      undefined,
      undefined,
      ctx,
    );
    assert.ok(details.ok);
    return details;
  }
  const chosen = await generate(1),
    other = await generate(2);
  assert.deepEqual(await settle("Choose an option"), []);
  await start();
  for (const [name, base, asset] of [
    ["Cake", "ModItem", chosen],
    ["Joy", "ModBuff", other],
  ]) {
    writeFileSync(
      join(src, name + ".cs"),
      "public class " + name + " : " + base + " {}",
    );
    copyFileSync(join(cwd, asset.path), join(src, name + ".png"));
  }
  return {
    cwd,
    src,
    chosen,
    other,
    start,
    settle,
    emit: (event) => hooks.get("tool_result")?.(event, ctx),
    run: async (params) =>
      (
        await tool.execute(
          "call",
          { modDir, ...params },
          undefined,
          undefined,
          ctx,
        )
      ).details,
    validate: async (
      itemBindings = [{ key: "Coast/Cake", kind: "static" }],
    ) => {
      await validate(cwd, mod, src, itemBindings);
      return hooks.get("tool_result")?.(
        {
          parentToolCallId: "codemode",
          toolName: "validate_mod",
          input: { modDir },
          content: [{ type: "text", text: "PASS: fixture" }],
          details: { ok: true },
          isError: false,
        },
        ctx,
      );
    },
    abort: () => hooks.get("agent_settled")?.({ aborted: true }, ctx),
    switchSession() {
      session = "two";
    },
  };
}
test("validation creates a card from a finished item without a legacy art call", async (t) => {
  const f = await fixture(t);
  f.switchSession();
  await f.start();
  const result = await f.validate();
  assert.equal(result.content[0].text, "PASS: fixture");
  assert.match(
    result.content[1].text,
    /!\[Item preview\].*\[Art Card\].*\[Finished PNG\].*Cake\.png/s,
  );
  const [message] = await f.settle();
  assert.match(message.content, /Art Card/);
  assert.match(message.content, /Item preview/);
  assert.doesNotMatch(message.content, /Joy/);
});

test("validation links can be sent directly without an extra card", async (t) => {
  const f = await fixture(t);
  const result = await f.validate();
  const links = result.content[1].text;
  assert.ok(links.includes(markdownPath(f.chosen.card)));
  assert.ok(!links.includes(markdownPath(f.other.card)));
  assert.deepEqual(await f.settle(links), []);
});

test("nested validation delivers only the confirmed item after proposal, once", async (t) => {
  const f = await fixture(t);
  await f.validate();
  assert.deepEqual(await f.settle("Working", { continue: true }), []);
  const entries = await f.settle();
  assert.equal(entries.length, 1);
  const [message] = entries;
  assert.equal(message.type, "custom_message");
  assert.equal(message.display, true);
  assert.equal(message.customType, "Art Card");
  for (const key of ["preview", "card", "path"]) {
    assert.ok(message.content.includes(markdownPath(f.chosen[key])));
    assert.ok(!message.content.includes(markdownPath(f.other[key])));
  }
  assert.deepEqual(await f.settle(), []);
  await f.start();
  await f.validate();
  assert.deepEqual(await f.settle(), []);
});
test("supplement missing links only", async (t) => {
  const f = await fixture(t);
  await f.validate();
  const card = markdownPath(f.chosen.card);
  const [message] = await f.settle("[Art Card](" + card + ")");
  assert.ok(message);
  assert.ok(!message.content.includes(card));
  assert.ok(message.content.includes(markdownPath(f.chosen.preview)));
});
for (const reason of [
  "missing validation",
  "aborted",
  "error",
  "changed source",
  "changed card",
  "session switch",
  "complete reply",
])
  test("no fallback for " + reason, async (t) => {
    const f = await fixture(t);
    if (reason !== "missing validation") await f.validate();
    if (reason === "changed source") writeFileSync(join(f.src, "Cake.cs"), "");
    if (reason === "changed card")
      writeFileSync(join(f.cwd, f.chosen.card), "changed");
    if (reason === "session switch") f.switchSession();
    const text =
      reason === "complete reply"
        ? ["preview", "card", "path"]
            .map(
              (key) =>
                (key === "preview" ? "!" : "") +
                "[" +
                key +
                "](" +
                markdownPath(f.chosen[key]) +
                ")",
            )
            .join("\n")
        : "Done";
    assert.deepEqual(
      await f.settle(text, {
        outcome: ["aborted", "error"].includes(reason) ? reason : "completed",
      }),
      [],
    );
  });

test("failed validation supersedes a pass", async (t) => {
  const f = await fixture(t);
  await f.validate();
  await f.emit({ toolName: "validate_mod", isError: true });
  assert.deepEqual(await f.settle(), []);
});
for (const world of [true, false])
  test("animation registration world=" + world, async (t) => {
    const f = await fixture(t);
    const art = await f.run({
      type: "item_sheet",
      action: "animate",
      animation: "glow",
      reference: f.chosen.path,
      world: true,
    });
    assert.equal(art.ok, true);
    copyFileSync(join(f.cwd, art.output), join(f.src, "Cake.png"));
    writeFileSync(
      join(f.src, "Cake.cs"),
      "class Cake: ModItem {void Setup(){Main.RegisterItemAnimation(Type, new DrawAnimationVertical(" +
        art.animation.ticksPerFrame +
        ", " +
        art.animation.frames +
        "));ItemID.Sets.AnimatesAsSoul[Type] = " +
        world +
        ";}}",
    );
    await f.validate([
      { key: "Coast/Cake", kind: "animation", ...art.animation, world },
    ]);
    const entries = await f.settle();
    assert.equal(entries.length, world ? 1 : 0);
    if (world)
      assert.ok(entries[0].content.includes(markdownPath(art.preview)));
  });
for (const mode of ["cache", "copy", "changed copy", "wrong key"])
  test(
    "direct vanilla food texture uses the extracted key: " + mode,
    async (t) => {
      const f = await fixture(t);
      const cache = join(tmpdir(), "terraria-assets-v1");
      mkdirSync(cache, { recursive: true });
      const png = join(
        cache,
        createHash("sha256").update(randomUUID()).digest("hex") + ".png",
      );
      writeFileSync(
        png,
        encodePng({ width: 20, height: 60, rgba: Buffer.alloc(4800, 255) }),
        { flag: "wx" },
      );
      t.after(() => rmSync(png));
      await f.emit({
        toolName: "find_game_asset",
        details: {
          items: [
            {
              source: "vanilla",
              key: "Images/Item_4015",
              png,
              sha256: sha(png),
            },
          ],
        },
      });
      const source =
        mode === "cache"
          ? png
          : "your_mods/A (#%)/.preview/hamburger-sheet.png";
      if (source !== png) copyFileSync(png, join(f.cwd, source));
      const art = await f.run({
        type: "food",
        action: "check",
        reference: source,
        source,
      });
      assert.equal(art.ok, true);
      writeFileSync(
        join(f.src, "Cake.cs"),
        'class Cake: ModItem { void Setup(){ItemID.Sets.IsFood[Type]=true;} public override string Texture => "Terraria/Images/Item_4015"; }',
      );
      if (mode === "changed copy")
        writeFileSync(join(f.cwd, source), "changed");
      await f.validate([
        {
          key:
            mode === "wrong key"
              ? "Terraria/Images/Item_4016"
              : "Terraria/Images/Item_4015",
          kind: "food",
        },
      ]);
      const [entry] = await f.settle(
        source === png ? "Done" : "[Sheet](" + markdownPath(source) + ")",
      );
      if (mode === "wrong key") return assert.equal(entry, undefined);
      assert.ok(entry.content.includes(markdownPath(art.card)));
      assert.equal(
        entry.content.includes(markdownPath(art.output)),
        mode !== "copy",
      );
      assert.ok(!entry.content.includes(markdownPath(f.chosen.card)));
    },
  );

test("an abort clears proposals and a fresh validation reviews only the bound PNG", async (t) => {
  const f = await fixture(t);
  await f.abort();
  await f.start();
  await f.validate();
  const [message] = await f.settle();
  assert.match(message.content, /Cake\.png/);
  assert.ok(!message.content.includes(markdownPath(f.chosen.card)));
  assert.ok(!message.content.includes(markdownPath(f.other.card)));
});
test("a preview link is not an inline preview", async (t) => {
  const f = await fixture(t);
  await f.validate();
  const [message] = await f.settle(
    "[Preview](" + markdownPath(f.chosen.preview) + ")",
  );
  assert.ok(message.content.includes("![Item preview]("));
});
test("rechecking identical pixels respects the earlier card selected in chat", async (t) => {
  const f = await fixture(t);
  const second = await f.run({
    type: "item",
    action: "check",
    source: f.chosen.path,
    reference: f.chosen.path,
  });
  assert.notEqual(second.card, f.chosen.card);
  await f.validate();
  const [message] = await f.settle(
    "[Card](" + markdownPath(f.chosen.card) + ")",
  );
  assert.ok(!message.content.includes(".html"));
  assert.ok(message.content.includes(markdownPath(f.chosen.path)));
});
test("named animation constants and namespace select the item texture", async (t) => {
  const f = await fixture(t);
  const art = await f.run({
    type: "item_sheet",
    action: "animate",
    animation: "glow",
    reference: f.chosen.path,
  });
  mkdirSync(join(f.src, "Items"));
  copyFileSync(join(f.cwd, art.output), join(f.src, "Items/Cake.png"));
  writeFileSync(
    join(f.src, "Cake.cs"),
    "namespace Coast.Items; class Cake: ModItem {public const int FrameCount = " +
      art.animation.frames +
      "; public static readonly int TicksPerFrame = " +
      art.animation.ticksPerFrame +
      "; void Setup(){ Main.RegisterItemAnimation(Type, new DrawAnimationVertical(TicksPerFrame, FrameCount));ItemID.Sets.AnimatesAsSoul[Type] = true;}}",
  );
  await f.validate([
    { key: "Coast/Items/Cake", kind: "animation", ...art.animation },
  ]);
  const [entry] = await f.settle();
  assert.ok(entry.content.includes(markdownPath(art.preview)));
});
test("source PNG and punctuation after Markdown do not cause duplicate links", async (t) => {
  const f = await fixture(t);
  await f.validate();
  const [message] = await f.settle(
    "[PNG](your_mods/A%20%28%23%25%29/src/Coast/Cake.png)！\n[Art Card]( " +
      markdownPath(f.chosen.card) +
      " )。",
  );
  assert.equal(
    message.content,
    "![Item preview](" + markdownPath(f.chosen.preview) + ")",
  );
});

test("a deleted duplicate cannot hide the valid card", async (t) => {
  const f = await fixture(t);
  const duplicate = await f.run({
    type: "item",
    action: "check",
    reference: f.chosen.path,
    source: f.chosen.path,
  });
  rmSync(join(f.cwd, duplicate.card));
  await f.validate();
  const [entry] = await f.settle();
  assert.ok(entry.content.includes(markdownPath(f.chosen.card)));
});
test(
  "Roslyn scopes item bindings to each class",
  { skip: !process.env.TML_DIAGNOSTIC_DIR },
  async (t) => {
    const f = await fixture(t);
    writeFileSync(join(f.src, "build.txt"), "version = 1.0");
    writeFileSync(
      join(f.src, "Cake.cs"),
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
      f.src,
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
    await f.validate(itemBindings);
    const [entry] = await f.settle();
    assert.ok(entry.content.includes(markdownPath(f.chosen.card)));
    assert.ok(!entry.content.includes(markdownPath(f.other.card)));
  },
);
