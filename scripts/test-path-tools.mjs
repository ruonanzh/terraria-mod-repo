import test from "node:test";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
test("register and execute path and runtime tools in an isolated workspace", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "Tools – tests "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = {
    ...process.env,
    TERRARIA_TEST_SAVE: join(cwd, "save"),
    TERRARIA_TEST_STEAM: cwd,
  };
  for (const dir of ["tools/xnb-reader/dist", "tools/modder-compiler/dist"])
    cpSync(dir, join(cwd, dir), { recursive: true });
  const dir = join(cwd, "steamapps/common/Terraria");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "Terraria.exe"), "");
  writeFileSync(
    join(cwd, "steamapps/appmanifest_105600.acf"),
    '"appid" "105600" "installdir" "Terraria"',
  );
  const bun = (process.env.PATH || "")
    .split(process.platform === "win32" ? ";" : ":")
    .flatMap((p) => [
      join(p, "bun.exe"),
      join(p, "node_modules/bun/bin/bun.exe"),
      join(p, "bun"),
    ])
    .find(existsSync);
  const tool = (ext, name, args = {}) =>
    execFileSync(
      bun,
      [
        resolve("scripts/dev-harness.mjs"),
        resolve(".pi/extensions/" + ext + ".ts"),
        name,
        JSON.stringify(args),
      ],
      { cwd, env, encoding: "utf8", windowsHide: true },
    );
  assert.match(tool("try-set-game-dir", "try_set_game_dir"), /recorded/);
  const file = join(cwd, ".gamer-agent.local.json"),
    before = readFileSync(file);
  assert.match(
    tool("check-game-paths", "check_game_paths"),
    /PASS[\s\S]*subscription status unknown/i,
  );
  assert.deepEqual(readFileSync(file), before);
  assert.match(
    tool("set-game-dir", "set_game_dir", { gameDir: dir }),
    /already correct/,
  );
  assert.match(
    tool("runtime-check", "check_runtime", { target: "pack" }),
    /PASS/,
  );
  const manual = join(cwd, "Manual Terraria");
  mkdirSync(manual);
  writeFileSync(join(manual, "Terraria.exe"), "");
  for (const state of [
    { ...JSON.parse(before), gameDir: manual },
    { gameDir: manual },
  ]) {
    const raw = JSON.stringify(state);
    writeFileSync(file, raw);
    assert.match(
      tool("check-game-paths", "check_game_paths"),
      /FAIL:.*NEXT:.*try_set_game_dir/s,
    );
    assert.equal(readFileSync(file, "utf8"), raw);
    assert.match(tool("try-set-game-dir", "try_set_game_dir"), /recorded/);
    assert.equal(
      JSON.parse(readFileSync(file)).gameAssembly,
      join(manual, "Terraria.exe"),
    );
    assert.match(
      tool("check-game-paths", "check_game_paths"),
      /PASS[\s\S]*subscription status unknown/i,
    );
    assert.match(
      tool("runtime-check", "check_runtime", { target: "pack" }),
      /PASS/,
    );
  }
  assert.match(
    tool("runtime-install", "install_runtime", { target: "modder" }),
    /modder/i,
  );
});
