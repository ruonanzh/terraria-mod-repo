import test from "node:test";
import assert from "node:assert/strict";
import { diagnose, checkManifest } from "../.pi/lib/tml-diagnostics.ts";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
test("manifest line and reference checks", () => {
  assert.match(checkManifest("# header\n\nversion = v1")[0], /build.txt:3/);
  assert.deepEqual(
    checkManifest("version = 1.2\nweakReferences = Optional"),
    [],
  );
  assert.match(
    checkManifest("modReferences = A@1.0\nweakReferences = A").join(" "),
    /duplicate/,
  );
  assert.match(checkManifest("weakReferences = A@v1")[0], /version/);
});
const { TML_DIAGNOSTIC_CASES: cases, TML_DIAGNOSTIC_DIR: tml } = process.env;
for (const [name, code] of Object.entries({
  clean: "",
  repair: "",
  missing: "missing texture",
  case: "texture case",
  extension: "omit .png",
  legacy: "SetDefault",
  version: "version",
  noTooltip: "missing key",
  placeholder: "placeholder",
  unclosed: "HJSON",
  truncated: "",
  unregistered: "",
})) {
  test("mod diagnostics " + name, { skip: !cases || !tml }, async () => {
    const root = join(cases, name, "LabClay");
    const list = readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) =>
        join(e.parentPath, e.name)
          .slice(root.length + 1)
          .replaceAll("\\", "/"),
      );
    const digest = () =>
      list.map((p) =>
        createHash("sha256")
          .update(readFileSync(join(root, p)))
          .digest("hex"),
      );
    const before = digest();
    const { warnings, errors } = await diagnose(root, list, tml);
    assert.deepEqual(digest(), before);
    assert.equal(errors.length, name === "unclosed" ? 1 : 0, errors.join());
    const all = warnings.concat(errors);
    assert.equal(all.length, code ? 1 : 0, all.join());
    if (code) assert.ok(all[0].includes(code), all[0]);
  });
}
