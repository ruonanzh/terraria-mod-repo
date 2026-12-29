import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile, cp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import register from "../.pi/extensions/inspect-game-code.ts";
import {
  configSignature,
  loadConfig,
} from "../vendor/csharp-game-inspector/lib/decompile.ts";

const root = await mkdtemp(join(tmpdir(), "terraria-code-lines-"));
const cwd = join(root, "repo");
const before = process.env.DECOMPILED_ROOT;
process.env.DECOMPILED_ROOT = join(root, "cache");
after(async () => {
  if (before === undefined) delete process.env.DECOMPILED_ROOT;
  else process.env.DECOMPILED_ROOT = before;
  await rm(root, { recursive: true, force: true });
});
const folder = join(root, "cache", "repo-vanilla"),
  dir = join(folder, "cs", "Terraria");
const file = join(cwd, "Terraria.exe");
await mkdir(dir, { recursive: true });
await cp(".pi/lib/decompile.json", join(cwd, ".pi/lib/decompile.json"));
await writeFile(file, "fixture");
await writeFile(
  join(cwd, ".gamer-agent.local.json"),
  JSON.stringify({ gameDir: cwd, gameAssembly: file }),
);
await writeFile(
  join(folder, "MANIFEST.json"),
  JSON.stringify({
    config: { signature: configSignature(loadConfig(cwd)) },
    assemblies: [
      {
        name: "Terraria.exe",
        dllPath: file,
        sha256: createHash("sha256").update("fixture").digest("hex"),
      },
    ],
  }),
);
const overloads = Array.from(
  { length: 23 },
  (_, n) => "public void Use(T" + n + " arg) {}",
);
const body = [
  "public void Run()",
  "{",
  ...Array.from({ length: 211 }, (_, n) => "  // step " + n),
  "}",
];
const type = ["class Fixture", "{", ...overloads, ...body, "}"];
const wide = [
  "public void Wide() {",
  "x".repeat(25000),
  "y".repeat(25000),
  "\u754c".repeat(17000),
  "}",
];
await writeFile(join(dir, "Fixture.cs"), type.join("\r\n") + "\r\n");
await writeFile(
  join(dir, "Long.cs"),
  ["class Long", "{", ...wide, "}"].join("\n"),
);
let tool;
register({
  registerTool(t) {
    tool = t;
  },
});
async function query(action, params = {}) {
  const r = await tool.execute(
    "test",
    { action, target: "Fixture", ...params },
    undefined,
    undefined,
    { cwd },
  );
  const text = r.content[0].text;
  assert.ok(Buffer.byteLength(text) <= 49152);
  assert(!text.includes("\uFFFD"));
  const data = r.structuredContent;
  assert.equal(data.status, "PASS", text.slice(0, 170));
  assert.deepEqual(JSON.parse(text.match(/^# Page: (.+)/m)[1]), data.page);
  return typeof data.text === "string"
    ? { ...data, text: data.text.replace(/\r$/, "") }
    : data;
}
for (const [action, expected] of [
  ["type", type],
  ["body", body],
]) {
  const page = (options = {}) =>
    query(action, {
      ...(action === "body" ? { member: "Run" } : {}),
      ...options,
    });
  test(
    action + " counts body lines only, even without a compiler or probe",
    async () => {
      const p = await page({ offset: 1, limit: 2 });
      assert.equal(p.page.next_offset, 3);
      assert.deepEqual(p.text.split("\n"), expected.slice(1, 3));
      const end = await page({ offset: expected.length - 2, limit: 2 });
      assert.deepEqual(end.text.split("\n"), expected.slice(-2));
      assert.equal(end.page.next_offset, null);
      const empty = await page({ offset: 3000 });
      assert.equal(empty.page.returned, 0);
      assert.equal(empty.page.next_offset, null);
    },
  );
  test(
    action + " defaults to 200 lines without dropping the tail",
    async () => {
      const p = await page();
      assert.equal(p.page.next_offset, 200);
      const end = await page({ offset: 200 });
      assert.deepEqual((p.text + "\n" + end.text).split("\n"), expected);
    },
  );
}
test("body returns every overload beyond the first twenty", async () => {
  const first = await query("body", { member: "Use", limit: 40 });
  assert.equal(first.page.next_offset, 40);
  const last = await query("body", { member: "Use", offset: 40 });
  assert.equal(first.text + "\n" + last.text, overloads.join("\n\n"));
});
test("vanilla search defaults to fifty hits", async () => {
  const r = await query("search", { target: "step" });
  assert.equal(r.rows.length, 50);
  assert.equal(r.page.next_offset, 50);
});
test("body paging counts whole lines and resumes after long lines", async () => {
  const page = (offset) =>
    query("body", { target: "Long", member: "Wide", offset });
  const first = await page(0);
  assert.equal(first.page.next_offset, 2);
  assert.equal(first.text, wide.slice(0, 2).join("\n"));
  assert.equal((await page(3)).page.next_offset, 4);
  assert.equal((await page(4)).text, "}");
});
