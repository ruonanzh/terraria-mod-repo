import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { reader } from "../.pi/lib/asset-table.ts";
import { desktopDotnet, desktopEnv } from "../.pi/lib/desktop-dotnet.ts";

function texture(flags, rgba) {
  const readerName = Buffer.from("Microsoft.Xna.Framework.Content.Texture2DReader");
  const geometry = Buffer.alloc(20);
  [0, 1, 1, 1, rgba.length].forEach((value, i) => {
    geometry.writeInt32LE(value, 4 * i);
  });
  const payload = Buffer.concat([
    Buffer.from([1, readerName.length]),
    readerName,
    Buffer.from([0, 0, 0, 0, 0, 1]),
    geometry,
    rgba,
  ]);
  const compressed = (flags & 0x80) !== 0;
  const header = Buffer.from([0x58, 0x4e, 0x42, 0x77, 5, flags, 0, 0, 0, 0]);
  let body = payload;
  if (compressed) {
    // One LZX frame with an uncompressed block and no Intel E8 transform.
    const block = Buffer.alloc(16);
    block.writeUInt16LE(3 << 12, 0);
    block.writeUInt16LE(payload.length << 4, 2);
    [4, 8, 12].forEach((offset) => block.writeUInt32LE(1, offset));
    const frame = Buffer.alloc(9);
    frame.writeInt32LE(payload.length);
    frame[4] = 0xff;
    frame.writeUInt16BE(payload.length, 5);
    frame.writeUInt16BE(block.length + payload.length, 7);
    body = Buffer.concat([frame, block, payload]);
  }
  header.writeInt32LE(header.length + body.length, 6);
  return Buffer.concat([header, body]);
}

test("the asset reader uses the shipped DLL without a local SDK build", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "xnb reader "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const dist = "tools/xnb-reader/dist";
  cpSync(dist, join(cwd, dist), { recursive: true });
  assert.equal(reader(cwd), join(cwd, dist, "reader.dll"));
});

test("XNB reader accepts the profile bit independently of LZX compression", {
  skip: !process.env.PI_DESKTOP_DOTNET && "Pi Desktop runtime is required",
}, (t) => {
  const dir = mkdtempSync(join(tmpdir(), "terraria-xnb-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const rgba = Buffer.from([1, 2, 3, 255]);
  const flags = [0x00, 0x80, 0x81, 0x01, 0x40];
  const inputs = flags.map((flag) => {
    const bytes = texture(flag, rgba);
    const path = join(dir, flag.toString(16) + ".xnb");
    writeFileSync(path, bytes);
    return { path, sha256: createHash("sha256").update(bytes).digest("hex") };
  });
  const dotnet = desktopDotnet();
  const result = spawnSync(dotnet, [reader(process.cwd())], {
    env: desktopEnv(dotnet),
    input: inputs.map(({ path }) => path).join("\n") + "\n",
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  const lines = result.stdout.trim().split("\n").map((line) => JSON.parse(line));
  assert.equal(lines.length, flags.length);
  for (const [index, flag] of flags.entries()) {
    const expected = flag === 0x40 ? { error: "flags" } : {
      width: 1,
      height: 1,
      rgba: rgba.toString("base64"),
      sha256: inputs[index].sha256,
    };
    assert.deepEqual(lines[index], expected, "flags 0x" + flag.toString(16));
  }
});
