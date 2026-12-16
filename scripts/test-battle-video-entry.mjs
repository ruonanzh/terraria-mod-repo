import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import register from "../.pi/extensions/generate-2d-asset.ts";
import { encodePng } from "../.pi/lib/art-png.ts";
import { useArkImageCredential } from "./fixtures/ark-image.mjs";

test("the registered battle video requests approval without submitting a cancelled request", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "aota-battle-purpose-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/sample";
  const firstFrame = `${modDir}/approved.png`;
  mkdirSync(join(cwd, modDir), { recursive: true });
  const width = 80,
    height = 68;
  const rgba = Buffer.alloc(width * height * 4).fill(
    Buffer.from([36, 44, 77, 255]),
  );
  writeFileSync(join(cwd, firstFrame), encodePng({ width, height, rgba }));
  useArkImageCredential(t, cwd);
  const fetch = t.mock.method(globalThis, "fetch", () =>
    assert.fail("A cancelled generation must not fetch."),
  );

  let tool;
  register({
    registerTool(value) {
      tool = value;
    },
    getSettings: () => ({}),
  });
  const payloads = [];
  const ctx = {
    cwd,
    hasUI: true,
    sessionManager: {
      getEntries: () => [
        {
          type: "custom",
          customType: "mod",
          data: { modPath: join(cwd, modDir) },
        },
      ],
    },
    ui: {
      supportedAssetCreditsProviders: ["ark"],
      confirmLocalizedResult: async (_title, _message, payload) => {
        payloads.push(payload);
        return "cancelled";
      },
    },
  };
  const result = await tool.execute(
    "battle-purpose",
    {
      action: "generate",
      type: "npc",
      video: "submit",
      modDir,
      name: "pose",
      source: firstFrame,
      reference: firstFrame,
      palette: ["#111827", "#e9e2d6"],
      prompt: "Use the approved style.",
    },
    undefined,
    undefined,
    ctx,
  );
  assert.equal(result.details.code, "ARK_GENERATION_CANCELLED_BY_PLAYER");
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(payloads, [
    {
      id: "asset.credits",
      provider: "ark",
      operation: "video",
      model: "doubao-seedance-2.5-flash",
    },
  ]);
});
