import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const cwd = resolve(import.meta.dirname, "..");
const sdkFile = resolve(
  cwd,
  "../pi-desktop/node_modules/@earendil-works/pi-coding-agent/dist/index.js",
);

test("the trusted workspace exposes direct art tools without loading project art delegates", async (t) => {
  if (!existsSync(sdkFile))
    return t.skip(
      "Install the sibling pi-desktop dependencies for the SDK check.",
    );
  const sdk = await import(pathToFileURL(sdkFile).href);
  const agentDir = await mkdtemp(join(tmpdir(), "terraria-art-session-"));
  t.after(() => rm(agentDir, { recursive: true, force: true }));
  const modelRuntime = await sdk.ModelRuntime.create({
    authPath: join(agentDir, "auth.json"),
    modelsPath: null,
    refreshOnCreate: false,
  });
  const settingsManager = sdk.SettingsManager.create(cwd, agentDir, {
    projectTrusted: true,
  });
  const services = await sdk.createAgentSessionServices({
    cwd,
    agentDir,
    modelRuntime,
    settingsManager,
  });
  assert.deepEqual(services.resourceLoader.getExtensions().errors, []);
  const { session } = await sdk.createAgentSessionFromServices({
    services,
    sessionManager: sdk.SessionManager.inMemory(cwd),
  });
  try {
    await session.bindExtensions({ mode: "rpc" });
    const names = session.getActiveToolNames();
    assert(!names.includes("generate_2d_asset"));
    assert(names.includes("process_2d_asset"));
    assert(names.includes("preview_2d_asset"));
    assert(!names.includes("generate_concept_art"));
    const definitions = session.getAllTools();
    const manifest = JSON.parse(readFileSync(join(cwd, "mod-repo.json"), "utf8"));
    assert(!manifest.additionalTools.includes("generate_2d_asset"));
    const local = definitions.find(
      (t) => t.name === "process_2d_asset",
    ).parameters;
    assert.deepEqual(
      local.properties.action.anyOf.map((v) => v.const),
      ["recolor", "pixelate", "outline", "animate"],
    );
    assert.deepEqual(local.required, ["action", "source", "out"]);
    assert.equal(local.properties.preview, undefined);
    const preview = definitions.find(
      (t) => t.name === "preview_2d_asset",
    ).parameters;
    assert.deepEqual(preview.required, ["type", "source"]);
    assert.deepEqual(
      preview.properties.type.anyOf.map((v) => v.const),
      [
        "image", "on_ground", "item", "animated_item", "food", "animation",
        "wearable", "mount", "furniture", "block", "grass", "wall",
      ],
    );
    assert.equal(preview.properties.itemId.type, "integer");
    const registered = definitions.map((tool) => tool.name);
    assert.equal(registered.includes("subagent"), false);
    assert.deepEqual(
      registered.filter((name) => name.startsWith("preview_terraria_")),
      [],
    );
    assert(!registered.includes("generate_2d_asset"));
  } finally {
    await session.dispose();
  }
});
