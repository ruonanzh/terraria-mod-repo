import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import register from "../.pi/extensions/generate-2d-asset.ts";
import { encodePng } from "../.pi/lib/art-png.ts";

function setup(t) {
  let tool;
  const getSettings = t.mock.fn(() => {
    throw Error("offline");
  });
  t.after(() => assert.equal(getSettings.mock.callCount(), 0));
  register({
    registerTool(value) {
      tool = value;
    },
    getSettings,
  });
  const cwd = mkdtempSync(join(tmpdir(), "terraria-item-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/Blue";
  mkdirSync(join(cwd, modDir), { recursive: true });
  const reference = modDir + "/item.png";
  const rgba = Buffer.alloc(16 * 16 * 4, 120);
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
  writeFileSync(
    join(cwd, reference),
    encodePng({ width: 16, height: 16, rgba }),
  );
  const bad = { width: 16, height: 36, rgba: Buffer.alloc(16 * 36 * 4, 255) };
  writeFileSync(join(cwd, modDir, "bad.png"), encodePng(bad));
  const ctx = {
    cwd,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: modDir } },
      ],
    },
  };
  return (p) =>
    tool.execute(
      "id",
      { modDir, reference, type: "item_sheet", ...p },
      undefined,
      undefined,
      ctx,
    );
}

test("item animation inputs cannot enter paid generation or video", async (t) => {
  const call = setup(t);
  for (const input of [
    { action: "animate", type: "static", animation: "glow" },
    { action: "animate", video: "submit", animation: "glow" },
    { action: "generate", type: "static", frames: 8 },
    { action: "generate", type: "static", sources: ["a.png", "b.png"] },
  ])
    await assert.rejects(call(input), /INVALID_\w+: .*item_sheet/);
});

test("offline item delivery uses actual registration and world settings", async (t) => {
  const call = setup(t);
  for (const world of [true, false]) {
    const { details, content } = await call({
      action: "animate",
      animation: "glow",
      world,
    });
    assert.equal(details.ok, true);
    const text = content[0].text;
    assert.ok(
      text.includes(
        "DrawAnimationVertical(" + details.animation.ticksPerFrame + ", 8)",
      ),
    );
    assert.equal(text.includes("AnimatesAsSoul"), world);
    assert.equal(text.includes("world drop stays static"), !world);
    assert.match(
      text,
      /Send the animation preview, Art Card and \[finished PNG\]/,
    );
    for (const key of ["output", "preview", "card"])
      assert.ok(text.includes("(" + details[key] + ")"), key);
    assert.equal(content[1].mimeType, "image/png");
  }
});
test("failed item animation checks explain gap repair before delivery", async (t) => {
  const call = setup(t);
  const check = { action: "check", source: "your_mods/Blue/bad.png" };
  await assert.rejects(call(check), /INVALID_\w+: .*frames.*duration/);
  const { content } = await call({ ...check, frames: 2, duration: 1 });
  const text = content[0].text;
  assert.match(text, /^FAIL/);
  assert.doesNotMatch(text, /RegisterItemAnimation|Send the|finished PNG/);
  assert.match(text, /NEXT: .*gap.*check/);
});
