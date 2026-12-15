import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

// Windows developer probe. Run once per build with the path to the vanilla executable.
// Only the digest and the observed text leave the disposable working directory.
const source = process.argv[2];
if (process.platform !== "win32" || !source)
  throw Error("Run on Windows with a local Terraria.exe argument.");
const sandbox = mkdtempSync(join(tmpdir(), "vanilla-a3-"));
const packs = join(sandbox, "ResourcePacks");
const env = {
  ...process.env,
  USERPROFILE: sandbox,
  APPDATA: sandbox,
  LOCALAPPDATA: sandbox,
  TEMP: sandbox,
  TMP: sandbox,
};
const options = {
  cwd: sandbox,
  env,
  windowsHide: true,
  encoding: "utf8",
  timeout: 60000,
};
const sha = (path) =>
  createHash("sha256").update(readFileSync(path)).digest("hex");
const before = sha(source);
const sample = process.argv[3]
  ? resolve(process.argv[3])
  : resolve(
      import.meta.dirname,
      "../../reference/example_mod/resource_pack/pack",
    );
const json = (path) => JSON.parse(readFileSync(join(sample, path), "utf8"));
const targetLocale =
  process.argv[3] &&
  !existsSync(join(sample, "Content/Localization/en-US.json"))
    ? "zh-Hans"
    : "en-US";
const expectedName = process.argv[3]
  ? json("pack.json").Name
  : "My Resource Packs";
const expectedTitle = process.argv[3]
  ? json(`Content/Localization/${targetLocale}.json`).UI.ResourcePacks
  : "My Resource Packs";
assert(expectedName && expectedTitle);
const exe = join(sandbox, "probe.exe");
const all = [];
function run(phase) {
  const rows = execFileSync(exe, [phase], options)
    .trimEnd()
    .split(/\r?\n/)
    .map((line) => line.split("\t"));
  const list = rows.shift();
  assert.deepEqual(
    list,
    phase === "installed"
      ? ["list", phase, "1", expectedName]
      : ["list", phase, "0", ""],
  );
  for (const flag of phase === "installed"
    ? ["off", "on", "off", "on", "off"]
    : ["off"]) {
    for (const culture of ["zh-Hans", "en-US"]) {
      const [kind, lang, count, digest] = rows.shift();
      assert.equal(kind, "others");
      assert.equal(lang, culture);
      assert(+count > 1000);
      const [observed, state, locale, title, workshop] = rows.shift();
      assert.deepEqual([observed, state, locale], [phase, flag, culture]);
      const row = { phase, flag, culture, title, workshop, count, digest };
      const base = all.find((r) => r.culture === culture);
      if (base) {
        assert.equal(row.digest, base.digest);
        assert.equal(row.workshop, base.workshop);
        assert.equal(
          row.title,
          flag === "on" && culture === targetLocale
            ? expectedTitle
            : base.title,
        );
      } else {
        assert(
          title && title !== "UI.ResourcePacks" && title !== expectedTitle,
        );
        assert(workshop && workshop !== "UI.Workshop");
      }
      all.push(row);
    }
  }
  assert.equal(rows.length, 0);
  return list;
}
try {
  mkdirSync(packs);
  copyFileSync(source, join(sandbox, "Terraria.exe"));
  assert.equal(sha(join(sandbox, "Terraria.exe")), before);
  execFileSync(
    join(process.env.WINDIR, "Microsoft.NET/Framework/v4.0.30319/csc.exe"),
    [
      "/nologo",
      "/platform:x86",
      "/out:" + exe,
      join(import.meta.dirname, "vanilla.cs"),
    ],
    options,
  );
  const baseline = run("baseline");

  const target = join(packs, "example");
  cpSync(sample, target, { recursive: true });
  const installed = run("installed");
  renameSync(target, join(sandbox, "withdrawn"));
  const cold = run("cold");
  assert.equal(sha(source), before);
  console.log(
    JSON.stringify(
      { sha256: before, baseline, installed, cold, observations: all },
      null,
      2,
    ),
  );
} finally {
  rmSync(sandbox, { recursive: true, force: true });
}
