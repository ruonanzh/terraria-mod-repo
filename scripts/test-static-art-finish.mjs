import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import test from "node:test";
import { decodePng, encodePng } from "../.pi/lib/art-png.ts";
import { runArtGeneration } from "../.pi/lib/art-generation.ts";
import { runStaticArtTool } from "../.pi/lib/static-art-tool.ts";
import {
  arkPngResponse,
  useArkImageCredential,
} from "./fixtures/ark-image.mjs";

test("finish a masked pose in one job and restore the native recipe offline", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "finish-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  useArkImageCredential(t, cwd);
  const modDir = "your_mods/test",
    reference = modDir + "/slot.png",
    mask = modDir + "/mask.png";
  mkdirSync(join(cwd, modDir), { recursive: true });
  const read = (file) => readFileSync(join(cwd, file));
  const write = (file, data) => writeFileSync(join(cwd, file), data);
  const rgba = Buffer.alloc(52 * 52 * 4, 255);
  write(reference, encodePng({ width: 52, height: 52, rgba }));
  rgba.fill(0, rgba.length / 2);
  write(mask, encodePng({ width: 52, height: 52, rgba }));
  const ctx = {
    cwd,
    hasUI: true,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: modDir } },
      ],
    },
    ui: { confirm: async () => true },
  };
  const post = t.mock.method(globalThis, "fetch", async () =>
    arkPngResponse(
      encodePng({
        width: 1024,
        height: 1024,
        rgba: Buffer.alloc(1024 * 1024 * 4, 255),
      }),
    ),
  );
  const params = { modDir, reference, type: "static" };
  const generate = (name) =>
    runArtGeneration(
      {
        ...params,
        action: "generate",
        name,
        mask,
        block: 1,
        pose: true,
        palette: ["#ff0000"],
        prompt: "Redraw",
      },
      ctx,
      { getSettings: () => ({}) },
    );
  const result = await generate("pose");
  assert.ok(result.ok, JSON.stringify(result));
  assert.ok(!Object.hasOwn(result, "comparison"));
  assert.ok(!Object.hasOwn(result, "card"));
  for (const key of [
    "reference",
    "request",
    "path",
    "preview",
  ]) {
    assert.equal(dirname(result[key]), dirname(result.raw), key);
    assert.ok(read(result[key]).length);
  }
  assert.notEqual(result.preview, result.raw);
  assert.deepEqual(result.check.actual, [52, 52]);
  assert.deepEqual(result.crop, result.geometry.crop);
  const native = read(result.path);
  const pixels = decodePng(native).rgba;
  assert.equal(pixels.toString("hex", 0, 4), "ff0000ff");
  assert.equal(pixels.subarray(-4).toString("hex"), "ffffffff");
  const retry = (extra) =>
    runStaticArtTool(
      {
        ...params,
        action: "process",
        name: "again",
        source: result.raw,
        ...extra,
      },
      ctx,
    );
  assert.deepEqual(read((await retry({})).path), native);
  assert.equal(
    (await retry({ name: "override", palette: ["#ffffff"], block: 2 })).scale,
    result.scale * 2,
  );
  await assert.rejects(retry({ reference: mask }), /REFERENCE_MISMATCH/);
  const alias = result.raw.replace(".preview", ".PREVIEW");
  if (existsSync(join(cwd, alias)))
    await assert.rejects(
      retry({ name: "case", source: alias, reference: mask }),
      /REFERENCE_MISMATCH/,
    );
  const receipt = JSON.parse(read(result.request));
  const broken = structuredClone(receipt);
  delete broken.recipe.geometry;
  write(result.request, JSON.stringify(broken));
  await assert.rejects(retry({ name: "broken" }), /INVALID_TASK_RECEIPT/);
  rmSync(join(cwd, result.request));
  rmSync(join(cwd, dirname(result.raw), "mask.png"));
  await assert.rejects(retry({ name: "missing" }), /MASK_REQUIRED/);
  write(result.request, JSON.stringify(receipt));
  await assert.rejects(retry({ mask: "" }), /INVALID_MASK/);
  delete receipt.recipe.masked;
  write(result.request, JSON.stringify(receipt));
  await assert.rejects(retry({}), /MASK_REQUIRED/);
  assert.deepEqual(read((await retry({ name: "legacy", mask })).path), native);
  receipt.recipe.palette = reference;
  write(result.request, JSON.stringify(receipt));
  await assert.rejects(retry({}), /INVALID_TASK_RECEIPT/);
  assert.equal(post.mock.callCount(), 1);

  post.mock.mockImplementationOnce(async () => {
    write(modDir + "/.preview/art-conflict/result.png", "existing");
    return arkPngResponse(read(result.raw));
  });
  const failed = await generate("conflict");
  assert.equal(failed.code, "OUTPUT_CONFLICT");
  assert.deepEqual(failed.geometry, result.geometry);
  assert.ok(read(failed.request).length);
  assert.equal(
    read(modDir + "/.preview/art-conflict/result.png").toString(),
    "existing",
  );
  const recovered = await retry({
    name: "recovered",
    source: failed.raw,
    reference: failed.reference,
  });
  assert.deepEqual(read(recovered.path), native);
  assert.equal(post.mock.callCount(), 2);
});
