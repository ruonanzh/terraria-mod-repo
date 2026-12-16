import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("check static image and sprite terminology in skill prose", (t) => {
  const root = mkdtempSync(join(tmpdir(), "terraria-standard-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const skill = join(root, ".pi", "skills", "art");
  mkdirSync(skill, { recursive: true });
  mkdirSync(join(root, "scripts"));
  const script = "check-prompt-standard-en.mjs";
  const checker = join(root, "scripts", script);
  copyFileSync(new URL(script, import.meta.url), checker);
  const run = (lines) => {
    writeFileSync(join(skill, "SKILL.md"), lines.join("\n"));
    const result = spawnSync(process.execPath, [checker], { encoding: "utf8", windowsHide: true });
    assert.ifError(result.error);
    assert.equal(result.stderr, "");
    return result;
  };
  const bad = [
    "description: Use WORN ART.",
    "Draw a placed object.",
    "Check Placed Objects.",
    "Draw removable clothing as worn.",
    "description: Use a still image.",
    "For still images, check the preview.",
    "| Use the finished still call's path. |",
    "Keep this for any still retry.",
    "Use the original still generation call.",
    "Approve the still before editing.",
    "Retry a still from Items.",
    "Check the stills.",
    "Use a still call.",
  ];
  const result = run(bad);
  assert.equal(result.status, 1, result.stdout);
  assert.deepEqual(
    [...result.stdout.matchAll(/SKILL\.md:(\d+)  \[term\]/g)].map((m) => Number(m[1])),
    bad.map((_, i) => i + 1),
  );
  const good = run([
    "Check the inventory icon.",
    "Check the sprite displayed on the player when equipped.",
    "Check the sprite displayed in the world after placement.",
    "The hat is worn by the player.",
    "The player placed a chair.",
    "Keep `worn art` and `placed objects`.",
    "~~~", "Draw removable clothing as worn.", "~~~",
    "description: Generate static images.",
    "The game still needs to load it.",
    "You can still retry a job.",
    "The tool still calls the API.",
    "The tool still retries failed jobs.",
    "The images still need review.",
    "The still valid path works.",
    "Still call the tool if the path changes.",
    "Use a static image or one animation frame.",
    "Keep `type=static` and `still image`.",
    "~~~", "Approve the still.", "~~~",
  ]);
  assert.equal(good.status, 0, good.stdout);
});
