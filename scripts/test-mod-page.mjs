import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const manifest = JSON.parse(
  read("editors/terraria_mod_page/.editor.tool.json"),
);
assert.equal(manifest.apiVersion, 1);
assert.equal(manifest.id, "terraria_mod_page");
assert.equal(manifest.name, "Terraria mod page");
assert.equal(manifest.mode, "edit");
assert.equal(manifest.entry, "index.html");
assert.deepEqual(manifest.match, ["your_mods/*/**.modpage.html"]);

const editor = read("editors/terraria_mod_page/editor.js");
assert.ok(editor.includes('pagePath = typeof data.file?.path === "string"'));
assert.ok(editor.includes("`/page-annotated ${JSON.stringify(pagePath)}`"));
assert.ok(
  editor.includes("Feedback sent. The agent will review your changes."),
);

const prompt = read(".pi/prompts/page-annotated.md");
assert.ok(prompt.includes("Terraria mod page"));
assert.ok(prompt.includes("${1:-not supplied}"));
const feedbackSection = "Read feedback and revise";
assert.ok(prompt.includes(feedbackSection));
assert.ok(prompt.includes("`mod-page`"));

const pageSkill = read(".pi/skills/mod-page/SKILL.md");
assert.ok(pageSkill.includes(`## ${feedbackSection}`));
assert.ok(pageSkill.includes("exactly one candidate"));
assert.ok(pageSkill.includes("the proposal, mod, or explanation"));
assert.ok(pageSkill.includes("data:image/png;base64"));
assert.ok(pageSkill.includes("Terraria proposal pages"));
assert.ok(
  pageSkill.includes(
    "without a writable bound mod directory summarizes in text",
  ),
);

const index = read("editors/terraria_mod_page/index.html");
assert.ok(index.includes("<title>Terraria mod page</title>"));
assert.ok(
  read("editors/terraria_mod_page/editor.css").includes(
    "Terraria mod-page editor",
  ),
);
for (const text of [
  '<html lang="en">',
  ">Reload<",
  ">Send to agent<",
  ">Comment<",
  ">Replace<",
]) {
  assert.ok(
    index.includes(text),
    `editor index contains English control: ${text}`,
  );
}
for (const text of [
  'comments.length === 1 ? "comment" : "comments"',
  "Sending…",
  "Page reloaded",
  "Select text to add a comment",
]) {
  assert.ok(editor.includes(text), `editor contains English status: ${text}`);
}
console.log(
  "PASS: mod-page editor, path-specific feedback, inline art, and English UI contract",
);

// The editor's normal serializer must keep player text inside its JSON block.
const noop = () => {};
const feedbackApi = runInNewContext(editor + "\n;({ readBlock, withBlock })", {
  document: {
    getElementById: () => ({ addEventListener: noop }),
    addEventListener: noop,
  },
  window: { addEventListener: noop },
  setTimeout,
});
const note = "Markup example: </script> and <b>";
const saved = feedbackApi.withBlock("<body></body>", [{ note }], { note });
assert.equal(feedbackApi.readBlock(saved).controls.note, note);
assert.equal(feedbackApi.readBlock(saved).comments[0].note, note);
assert.equal(feedbackApi.withBlock(saved, [], {}).trim(), "<body></body>");
