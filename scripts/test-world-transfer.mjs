import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import "../editors/world_editor/transfer.js";

const bytes = Buffer.from("example data");
const sha256 = createHash("sha256").update(bytes).digest("hex");
const directory = "worlds/3c73a2c1-2b3e-4150-b26c-b91ef4931a96";
const part = gzipSync(bytes).toString("base64");
function reader(meta = {}, data = part, base = directory) {
  return async (path) => {
    assert.ok([base + "/view/meta.json", base + "/view/0.txt"].includes(path));
    return { encoding: "utf8", data: path.endsWith(".txt") ? data :
      JSON.stringify({version:1,bytes:bytes.length,parts:1,sha256,...meta}) };
  };
}
test("viewer reads only fixed paths and checks bytes against the working cache", async () => {
  const buffer = await globalThis.readWorldBytes(reader(),directory);
  assert.deepEqual(Buffer.from(buffer),bytes);
  for (const info of [{parts:0},{parts:30},{bytes:bytes.length-1},{bytes:67108865},{version:2},{sha256:"0".repeat(64)}])
    await assert.rejects(globalThis.readWorldBytes(reader(info),directory), {code:"VIEW_CACHE_INVALID"});
  await assert.rejects(globalThis.readWorldBytes(reader({},gzipSync("example datA").toString("base64")),directory),{code:"VIEW_CACHE_INVALID"});
  await assert.rejects(globalThis.readWorldBytes(async()=>{throw Error("missing")},directory),{code:"VIEW_CACHE_MISSING"});
});
test("a working world revision mismatch invalidates the preview", async () => {
  assert.deepEqual(Buffer.from(await globalThis.readWorldBytes(reader(), directory, {wld:sha256})), bytes);
  await assert.rejects(globalThis.readWorldBytes(reader(), directory, {wld:"0".repeat(64)}),{code:"VIEW_CACHE_INVALID"});
});
