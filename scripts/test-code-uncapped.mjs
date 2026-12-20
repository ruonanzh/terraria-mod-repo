import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

// Bind the registered extension to a disposable home before loading its cache path.
const cwd = await mkdtemp(join(tmpdir(), "terraria-uncapped-"));
after(() => rm(cwd, { recursive: true, force: true }));
const home = process.platform === "win32" ? "USERPROFILE" : "HOME";
const original = process.env[home];
process.env[home] = cwd;
const { cacheRoot, searchCode } = await import("../.pi/lib/decompile.ts");
if (original === undefined) delete process.env[home];
else process.env[home] = original;
assert.equal(
  cacheRoot,
  join(cwd, ".gamer-agent-pi/decompiled/terraria-mod-repo"),
);
const { default: register } =
  await import("../.pi/extensions/inspect-game-code.ts");
let tool;
register({ registerTool: (value) => (tool = value) });

const dir = join(cacheRoot, "vanilla");
await mkdir(dir, { recursive: true });
await mkdir(join(cwd, "tools/api-probe/lib"), { recursive: true });
const gameAssembly = join(cwd, "Fixture.exe");
await writeFile(gameAssembly, "fixture");
await writeFile(
  join(cwd, ".gamer-agent.local.json"),
  JSON.stringify({ gameAssembly, gameBuild: "fixture" }),
);
const key = {
  source: "vanilla",
  build: "fixture",
  coverage: ["Fixture.exe"],
  sha256: createHash("sha256").update("fixture").digest("hex"),
  probe: [],
};
await writeFile(
  join(dir, "MANIFEST.json"),
  JSON.stringify({ key, summary: { files: 1 } }),
);
const short = Array.from(
  { length: 610 },
  (_, i) => "before\nhit " + i + "\nafter",
);
const wide = Array.from(
  { length: 300 },
  (_, i) => "wide " + i + " " + "\u754c".repeat(70),
);
await writeFile(
  join(dir, "Player.cs"),
  [...short, ...wide, "public void Run() {}"].join("\n"),
);

test("registered search returns 600 hits plus path and context without line truncation", async () => {
  const result = await tool.execute(
    "id",
    {
      source: "vanilla",
      action: "search",
      target: "hit",
      context: 1,
      limit: 600,
    },
    undefined,
    undefined,
    { cwd },
  );
  const text = result.content[0].text;
  assert.ok(text.startsWith("PASS: vanilla fixture"));
  assert.equal(text.match(/^\d+: hit /gm).length, 600);
  assert.equal(text.match(/^\d+- /gm).length, 1200);
  assert.ok(text.includes("Path: " + join(dir, "Player.cs")));
  assert.ok(text.endsWith("\nNext page: offset=600."));
});

test("short pages omit capped notices and finish without a next offset", async () => {
  const page = (offset) => searchCode(dir, "hit", 600, 0, undefined, offset);
  const first = await page(0);
  assert.equal(
    first.split("\n")[0],
    '# search "hit": 600 match(es) in 1 file(s)',
  );
  const last = await page(600);
  assert.equal(last.match(/^\d+: hit /gm).length, 10);
  assert.ok(last.endsWith("hit 609"));
});

test("exhaustion differs from a search with no matches", async () => {
  assert.equal(
    await searchCode(dir, "absent", 600, 0, undefined, 610),
    '# search "absent": 0 match(es) in 0 file(s)\n0 matches',
  );
  const exhausted = await searchCode(dir, "hit", 600, 0, undefined, 610);
  assert.equal(exhausted, "No more results at offset=610.");
});

test("byte-limited pages resume at the first undisplayed hit", async () => {
  const prefix = "PASS: vanilla fixture files=1\n";
  let offset = 0;
  while (offset < wide.length) {
    const text = await searchCode(
      dir,
      "wide",
      Number.MAX_SAFE_INTEGER,
      0,
      undefined,
      offset,
      prefix,
    );
    assert.ok(Buffer.byteLength(prefix + text) <= 48000);
    const shown = [...text.matchAll(/^\d+: (wide .*)$/gm)].map((m) => m[1]);
    assert.ok(shown.length > 0);
    if (!offset) assert.ok(shown.length > 200 && shown.length < wide.length);
    assert.deepEqual(shown, wide.slice(offset, offset + shown.length));
    offset += shown.length;
    if (offset < wide.length)
      assert.ok(text.endsWith(`Next page: offset=${offset}.`));
    else assert.doesNotMatch(text, /Next page:/);
  }
});

for (const action of ["type", "body"]) {
  test(
    action + " keeps the title and reports an exhausted offset",
    async () => {
      const result = await tool.execute(
        "id",
        {
          source: "vanilla",
          action,
          target: "Player",
          member: "Run",
          offset: 3000,
        },
        undefined,
        undefined,
        { cwd },
      );
      const [, title, ...lines] = result.content[0].text.split("\n");
      assert.match(title, /Player\.cs.* offset=3000$/);
      assert.deepEqual(lines, ["No more results at offset=3000."]);
    },
  );
}
