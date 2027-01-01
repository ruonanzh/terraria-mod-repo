import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, delimiter } from "node:path";

const bun = (process.env.PATH || "")
  .split(delimiter)
  .flatMap((p) => [
    join(p, "bun.exe"),
    join(p, "node_modules/bun/bin/bun.exe"),
    join(p, "bun"),
  ])
  .find(existsSync);

test("Agent Host extension imports stay reloadable", () => {
  execFileSync(bun, ["scripts/check-extension-imports.mjs"]);
});

test("fresh extension inventory, skill metadata and editor identity", () => {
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
    "find_game_text",
    "inspect_game_api",
    "inspect_game_code",
    "install_mod",
    "install_runtime",
    "preview_2d_asset",
    "process_2d_asset",
    "run_mod",
    "set_game_dir",
    "try_set_game_dir",
    "validate_mod",
    "view_world",
  ]);
  const skills = readdirSync(".pi/skills").sort();
  assert.deepEqual(skills, [
    "2d-art",
    "2d-drawing",
    "2d-environment",
    "2d-equipment",
    "2d-hair",
    "2d-item",
    "2d-mount",
    "2d-npc",
    "2d-player-skin",
    "2d-projectile",
    "2d-sheet",
    "2d-static",
    "2d-tile",
    "2d-town-npc",
    "2d-ui",
    "font",
    "game-inspector",
    "how-to-speak",
    "localization",
    "mod-creator",
    "mod-installer",
    "mod-page",
    "music",
    "setup-workspace",
    "sound",
    "terraria-modder",
    "world-edit",
    "world-generation",
  ]);
  for (const name of skills)
    assert.ok(
      readFileSync(".pi/skills/" + name + "/SKILL.md", "utf8").includes(
        "name: " + name,
      ),
    );
  assert.deepEqual(readdirSync("editors").sort(), ["terraria_mod_page", "world_editor"]);
});

const skill = (name) =>
  readFileSync(join(".pi/skills", name, "SKILL.md"), "utf8");

test("player-facing guidance names defaults, destructive changes and read-only fallbacks", () => {
  const text = skill("how-to-speak");
  assert.match(text, /name every default/i);
  assert.match(text, /what will be lost/i);
  assert.match(text, /Game Helper[\s\S]*answer in text/i);
  assert.match(text, /tool failure from mod failure/i);
  assert.match(text, /build number/i);
});

test("setup distinguishes local work, game paths and target-specific tools", () => {
  const text = skill("setup-workspace");
  for (const tool of ["try_set_game_dir", "set_game_dir", "check_game_paths", "check_runtime", "install_runtime"])
    assert.ok(text.includes("`" + tool + "`"), tool);
  assert.match(text, /checks in order|each step separately/i);
  assert.match(text, /local PNG.*offline/i);
  assert.match(text, /no matches.*(does not require|skip)/i);
  for (const target of ["pack", "modder", "code"]) assert.ok(text.includes("`" + target + "`"));
  assert.match(text, /text, music, sound effects or fonts\s+does not require.*runtime check/i);
  assert.match(text, /Pi Desktop/);
  assert.doesNotMatch(text, /(?:install|use) (?:a compatible |the )?\.NET SDK/i);
});

test("creation separates questions, proposals, implementation and game evidence", () => {
  const text = skill("mod-creator");
  assert.match(text, /question.*without creating a project/i);
  assert.match(text, /proposal.*wait for confirmation/i);
  assert.match(text, /do not draw.*recolor.*implementation files before confirmation/i);
  assert.match(text, /validate_mod.*validate the revised project/i);
  assert.match(text, /save and load paths/i);
  assert.match(text, /only write or run a game test.*explicitly/i);
  assert.match(text, /without asking for test approval/i);
  assert.match(text, /pack test[^.]*client/i);
  assert.match(text, /Headless.*do not substitute a client launch/i);
  assert.match(text, /approval.*not authorize installation/i);
  assert.match(text, /source=modder/);
  for (const term of ["inspect_game_code", "status", "search", "inspect_game_api"])
    assert.ok(text.includes("`" + term + "`"), term);
  assert.match(text, /decompile/i);
});

test("installation reports the actual directory and distinguishes loader counts from project identity", () => {
  const text = skill("mod-installer");
  assert.match(text, /current launch log/i);
  assert.match(text, /_pimod1/);
  assert.doesNotMatch(text, /uninstall/i);
  for (const evidence of [/manifest ID/i, /version/i, /Loaded/i, /actual directory|directory returned/i])
    assert.match(text, evidence);
  assert.match(skill("how-to-speak"), /installer.*without.*bound.*text/i);
});

test("install_mod examples select both clients without an action parameter", () => {
  const examples = [...skill("mod-installer").matchAll(/^\x60install_mod\x60\s*\x60{3}json\n([\s\S]*?)\x60{3}/gm)]
    .map(([, json]) => JSON.parse(json));
  const cases = new Set();
  for (const example of examples) {
    const { world, target = "vanilla", modDir } = example;
    assert.ok(!("action" in example));
    assert.match(modDir, /^your_mods\/[^/]+$/);
    if (world !== undefined) {
      assert.ok(world.startsWith(modDir + "/worlds/"));
      assert.match(world, /\/worlds\/[^/]+\/project\.world\.json$/);
    }
    cases.add(`${world ? "world" : "pack"}:${target}`);
  }
  for (const example of ["world:vanilla", "world:modder", "pack:vanilla", "pack:modder"])
    assert.ok(cases.has(example), example);
});

test("skills do not direct players to another game's loader or maintainer scripts", () => {
  for (const name of readdirSync(".pi/skills"))
    assert.doesNotMatch(
      skill(name),
      /GDPatch|RitsuLib|AOTA|Godot|node scripts\/|\b(?:EquipLoader|ExamplePerson)\b/i,
    );
});

test("registered tools expose English discovery hints and name their own workflow steps", async () => {
  const issues = [];
  for (const file of readdirSync(".pi/extensions").filter((f) =>
    f.endsWith(".ts"),
  )) {
    const { default: register } = await import("../.pi/extensions/" + file);
    register({
      registerCommand() {},
      registerTool(tool) {
        if (!tool.promptSnippet?.trim())
          issues.push(tool.name + " missing snippet");
        if (
          !tool.promptGuidelines?.length ||
          !tool.promptGuidelines.every((s) => s.includes(tool.name))
        )
          issues.push(tool.name + " missing named usage guidance");
        const text = [
          tool.description,
          tool.promptSnippet,
          ...(tool.promptGuidelines ?? []),
        ].join(" ");
        assert.doesNotMatch(text, /GDPatch|RitsuLib|AOTA|Godot/i);
      },
    });
  }
  assert.deepEqual(issues, []);
});

test("asset replies distinguish evidence, source paths and preview targets", () => {
  const reply = skill("how-to-speak");
  assert.match(reply, /%20.*%28.*%29.*%23.*%25/);
  assert.match(reply, /pixel differences/i);
  assert.match(reply, /build ID/i);
  assert.match(reply, /offline checks/i);
  assert.match(reply, /untested|unverified|not checked/i);
  assert.match(skill("mod-creator"), /original key, case and dimensions/);
});

test("Game Helper cannot launch a mod through additionalTools", () => {
  const { additionalTools } = JSON.parse(readFileSync("mod-repo.json", "utf8"));
  assert.ok(additionalTools.includes("find_game_text"));
  assert.ok(!additionalTools.includes("run_mod"));
});

test("world guidance connects the editor and validation to independent saves", () => {
  const generation = skill("world-generation"), edit = skill("world-edit");
  for (const name of ["world-generation", "world-edit"]) {
    assert.ok(skill("mod-creator").includes("../"+name+"/SKILL.md"));
    assert.ok(!skill(name).includes(".twld"));
  }
  assert.match(generation, /generate\.ts[\s\S]*--select/);
  assert.match(edit,/working|world\.wld/);
  assert.match(edit,/await save\(world\)/);
  assert.match(skill("mod-installer"), /new save/i);
  assert.match(edit, /mod-installer\/SKILL\.md/);
  for (const name of ["mod-installer", "mod-creator", "world-edit", "mod-page", "how-to-speak", "setup-workspace"])
    assert.doesNotMatch(skill(name), /world[ -]preset|packTarget/i);
  assert.match(skill("how-to-speak"), /World Editor.*\n[\s\S]*working\/world\.wld/);
  for(const doc of [generation, edit]){
    for(const block of doc.matchAll(/\x60(\w+)\x60\s*\x60{3}json\n([\s\S]*?)\x60{3}/g)){
      const params=JSON.parse(block[2]);
      if (block[1] === "inspect_game_code") {
        assert.equal(params.source, "vanilla");
        assert.equal(params.action, "search");
        assert.ok(params.target);
        continue;
      }
      assert.ok(["install_mod","validate_mod","view_world"].includes(block[1]));
      assert.match(params.world,/\/worlds\/.+\/project\.world\.json$/);
    }
  }
});

test("the catalog distinguishes worlds from packages and keeps deployment out of Game Helper", () => {
  const repo = JSON.parse(readFileSync("mod-repo.json","utf8"));
  assert.equal(repo.artifacts.world,"worlds/<id>/project.world.json");
  assert(!repo.additionalTools.includes("install_mod"));
});
