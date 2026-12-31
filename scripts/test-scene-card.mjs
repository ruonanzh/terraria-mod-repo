import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { encodePng } from "../.pi/lib/art-png.ts";
import { renderSceneCard } from "../tools/art-card/scene.ts";

const png = (width, height, color) =>
  encodePng({ width, height, rgba: Buffer.alloc(width * height * 4, color) });
const frame = (pose, wing) => ({
  pose,
  wing,
  boxes: [[0, 56 * pose, 40, 54]],
  before: png(48, 64, 10 + pose),
  after: png(48, 64, 40 + pose + (wing ?? 0)),
});
const cape = {
  name: "Cape <test>",
  key: "Images/Acc_Back_5",
  type: "wearable",
  original: png(40, 1120, 80),
  finished: png(40, 1120, 120),
  frames: [frame(0), frame(7), frame(11)],
  actions: [
    { name: "Stand", frames: [0] },
    { name: "Walk", frames: [1, 2, 1], duration: 0.5 },
  ],
  selected: 1,
  companion: "Images/Acc_Front_4",
  companionFromPack: false,
};
cape.frames[0].after = cape.frames[0].before;

test("a scene opens at the chosen pose with matching columns and feedback only", () => {
  const html = renderSceneCard(cape);
  assert.match(html, /Cape &lt;test&gt;/);
  assert.match(html, /Images\/Acc_Back_5/);
  assert.match(html, /Images\/Acc_Front_4/);
  assert.match(html, /40 × 1120/);
  assert.match(html, />Original game<[\s\S]*?>Replacement</);
  assert.match(html, /name="pose" value="1" checked>7</);
  assert.match(html, />Stand<[\s\S]*?>Walk</);
  assert.match(html, />Play<[\s\S]*?>Pause</);
  assert.match(html, /data-preview-only/);
  assert.doesNotMatch(html, /<details|class="native"|class="atlas"/);
  assert.equal(html.match(/class="sprite"/g).length, 2);
  assert.match(html, /textarea name="feedback"/);
  assert.doesNotMatch(html, /<script|<video|download=|https?:/i);
  for (const png of [cape.original, cape.finished])
    assert(!html.includes(png.toString("base64")));
  const images = cape.frames.flatMap((f) => [f.before, f.after]);
  for (const data of new Set(images.map((b) => b.toString("base64")))) {
    assert.equal(html.split(data).length, 2, "one embedded copy per image");
  }
});

test("mount poses keep both frame numbers and escape custom action labels", () => {
  const html = renderSceneCard({
    ...cape,
    type: "mount",
    key: "Images/Mount_Bee",
    companion: "Images/Mount_BeeWings",
    companionFromPack: true,
    frames: [frame(5, 5), frame(5, 6), frame(6, 5), frame(6, 6)],
    actions: [{ name: "<script>Fly</script>", frames: [0, 1, 3, 2] }],
  });
  assert.match(html, />Body \/ Wings</);
  for (const pair of ["5 / 5", "5 / 6", "6 / 5", "6 / 6"]) {
    assert.ok(html.includes(">" + pair + "<"), pair);
  }
  assert.match(html, /&lt;script&gt;Fly/);
  assert.doesNotMatch(html, /<script/);
});

test("a furniture strip labels the displayed styles in sheet order without playback controls", () => {
  const html = renderSceneCard({
    ...cape,
    type: "furniture",
    selected: 0,
    frames: [frame(0)],
    styles: { total: 68, shown: [0, 1] },
    styleNames: [
      { itemName: "Wooden Chair", itemNameZh: "Chair translated" },
      { itemName: "Toilet" },
    ],
  });
  assert.match(html, /#0.*Wooden Chair.*#1.*Toilet/);
  assert.match(html, /data-game-zh="Chair translated"/);
  assert.doesNotMatch(html, /name="pose"/);
});

test("terrain and furniture show just the scene comparison", () => {
  for (const type of ["furniture", "block", "grass", "wall"]) {
    const html = renderSceneCard({
      ...cape,
      key: "Images/Tiles_15",
      type,
      frames: [frame(0)],
      selected: 0,
      actions: undefined,
      companion: undefined,
      ...(type === "furniture" ? { itemId: 34, style: 0 } : {}),
    });
    assert.doesNotMatch(html, /name="(?:action|pose|speed)"|>Play<|>Pause</);
    assert.doesNotMatch(
      html,
      /<details|class="native"|class="atlas"|Both directions|another style/i,
    );
    if (type !== "furniture") assert.match(html, /texture variants/);
  }
});

test("scene labels are translated in both Chinese locales while user text stays intact", () => {
  const file = new URL(
    "../editors/terraria_mod_page/locale.js",
    import.meta.url,
  );
  const translate = runInNewContext(
    readFileSync(file, "utf8") + "\n;translate",
  );
  for (const type of [
    "wearable",
    "mount",
    "furniture",
    "block",
    "grass",
    "wall",
  ]) {
    const html = renderSceneCard({ ...cape, type });
    for (const [, label] of html.matchAll(
      /<span data-label>([^<]+)<\/span>/g,
    )) {
      assert.equal(translate(label, "en-US"), label);
      for (const locale of ["zh-CN", "zh-TW"]) {
        assert.notEqual(translate(label, locale), label, locale + " " + label);
      }
    }
  }
  assert.equal(translate(cape.name, "zh-CN"), cape.name);
});

test("default game names can be localized, but custom titles remain literal", () => {
  const input = {
    ...cape,
    name: "Wooden Chair",
    itemName: "Wooden Chair",
    itemNameZh: 'Chair <name> "quoted"',
  };
  assert.match(
    renderSceneCard(input),
    /data-game-zh="Chair &lt;name&gt; &quot;quoted&quot;"/,
  );
  assert.doesNotMatch(
    renderSceneCard({ ...input, name: "My chair" }),
    /data-game-zh/,
  );
});

test("clicking the current action again resumes playback after stepping", () => {
  const editor = readFileSync(
    new URL("../editors/terraria_mod_page/editor.js", import.meta.url),
    "utf8",
  );
  const play = { checked: false };
  const actions = {};
  const noop = () => {};
  const root = {
    addEventListener: (key, fn) => {
      actions[key] = fn;
    },
    querySelector: () => play,
  };
  runInNewContext(editor, {
    document: {
      getElementById: (id) =>
        id === "page" ? root : { addEventListener: noop },
      addEventListener: noop,
    },
    window: { addEventListener: noop },
    translate: (text) => text,
  });
  const target = {
    name: "action",
    closest: (sel) => sel === "[data-preview-only]" && root,
  };
  actions.click({ target });
  assert.equal(play.checked, true);
});

test("repeated poses with different accessory layers have distinct frame controls", () => {
  const frames = [0, 1, 2, 3].map((i) => ({
    ...frame(5),
    boxes: [[0, i * 56, 40, 56]],
  }));
  const html = renderSceneCard({
    ...cape,
    frames,
    actions: [{ name: "Fly", frames: [0, 1, 2, 3] }],
  });
  for (const i of [0, 1, 2, 3]) assert.ok(html.includes(">5 / " + i + "<"));
});

test("furniture embeds just the two views and keeps feedback and zoom", () => {
  const input = { ...cape, type: "furniture", frames: [frame(0)], selected: 0 };
  const html = renderSceneCard(input);
  assert.equal(html.match(/class="sprite"/g).length, 2);
  assert.ok(!html.includes(input.original.toString("base64")));
  assert.ok(!html.includes(input.finished.toString("base64")));
  assert.match(html, /textarea name="feedback"/);
  assert.match(html, /--zoom:[2-5]/);
});

test("transformations explain the hidden player on the card only", () => {
  const input = {
    ...cape,
    type: "mount",
    playerHidden: true,
    frames: [frame(0)],
    selected: 0,
    companion: undefined,
  };
  const html = renderSceneCard(input);
  assert.match(html, /Terraria hides the player/);
  assert.doesNotMatch(html, /name="(?:action|pose|speed)"/);
  const translate = runInNewContext(
    readFileSync(
      new URL("../editors/terraria_mod_page/locale.js", import.meta.url),
      "utf8",
    ) + "\n;translate",
  );
  const line = html.match(
    /<span data-label>(Terraria hides the player[^<]*)<\/span>/,
  )[1];
  for (const lang of ["zh-CN", "zh-TW"])
    assert.notEqual(translate(line, lang), line);
  assert.doesNotMatch(
    renderSceneCard({ ...input, playerHidden: false }),
    /Terraria hides the player/,
  );
});

test("small static furniture has one zoomed comparison without playback controls", () => {
  const html = renderSceneCard({
    ...cape,
    type: "furniture",
    staticSample: true,
    frames: [frame(0)],
    selected: 0,
  });
  assert.doesNotMatch(html, /class="native"/);
  assert.match(html, /--zoom:[2-5]/);
  assert.doesNotMatch(html, /name="pose"/);
});
