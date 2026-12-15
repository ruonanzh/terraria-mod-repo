import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, delimiter } from "node:path";
test("fresh extension inventory, skill metadata and editor identity", () => {
  const bun = (process.env.PATH || "")
    .split(delimiter)
    .flatMap((p) => [
      join(p, "bun.exe"),
      join(p, "node_modules/bun/bin/bun.exe"),
      join(p, "bun"),
    ])
    .find(existsSync);
  const names = readdirSync(".pi/extensions")
    .filter((f) => f.endsWith(".ts"))
    .flatMap((f) =>
      JSON.parse(
        execFileSync(bun, ["scripts/dev-harness.mjs", ".pi/extensions/" + f], {
          encoding: "utf8",
          windowsHide: true,
        }),
      ),
    );
  assert.deepEqual(names.sort(), [
    "check_game_paths",
    "check_runtime",
    "find_game_asset",
    "inspect_game_api",
    "inspect_game_code",
    "install_mod",
    "install_runtime",
    "set_game_dir",
    "try_set_game_dir",
    "validate_mod",
  ]);
  const skills = readdirSync(".pi/skills").sort();
  assert.deepEqual(skills, [
    "how-to-speak",
    "mod-creator",
    "mod-installer",
    "mod-page",
    "setup-workspace",
  ]);
  for (const name of skills)
    assert.ok(
      readFileSync(".pi/skills/" + name + "/SKILL.md", "utf8").includes(
        "name: " + name,
      ),
    );
  assert.deepEqual(readdirSync("editors"), ["terraria_mod_page"]);
});
