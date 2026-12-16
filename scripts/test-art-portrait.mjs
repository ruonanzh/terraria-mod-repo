import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { executable } from "../tools/art-portrait/native.mjs";
import { readGpl, writeGpl } from "../.pi/lib/art-gpl.ts";
test("the two native binaries match the documented builds and ship their license terms", () => {
  for (const [name, digest] of [
    [
      "windows-x64/unfake.exe",
      "fb37871115926b88f9cc12bacaba5cf8297aecd78ebd96071dc951b5c76b93f9",
    ],
    [
      "macos-arm64/unfake",
      "ce5768200a969377ab240c6d9acc9b4a6e3031df1d2ee5c9dc211c1e628c2f0a",
    ],
  ]) {
    assert.equal(
      createHash("sha256")
        .update(readFileSync("vendor/unfake/" + name))
        .digest("hex"),
      digest,
    );
  }
  for (const name of ["LICENSE", "imagequant-COPYRIGHT"])
    assert.ok(readFileSync("vendor/unfake/" + name).length > 100);
  if (["darwin", "win32"].includes(process.platform))
    assert.match(executable(), /unfake/);
  assert.deepEqual(readGpl(writeGpl(["#001122"])), ["#001122"]);
});
