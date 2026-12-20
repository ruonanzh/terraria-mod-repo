import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { inspect } from "../.pi/lib/decompile.ts";

const cwd = await mkdtemp(join(tmpdir(), "terraria-code-lines-"));
after(() => rm(cwd, { recursive: true, force: true }));
const root = join(cwd, "cache");
const dir = join(root, "vanilla");
const file = join(cwd, "Fixture.exe");
await mkdir(join(cwd, "tools/api-probe/lib"), { recursive: true });
await mkdir(dir, { recursive: true });
await writeFile(file, "fixture");
const key = {
  source: "vanilla",
  build: "fixture",
  coverage: ["Fixture.exe"],
  sha256: createHash("sha256").update("fixture").digest("hex"),
  probe: [],
};
await writeFile(
  join(dir, "MANIFEST.json"),
  JSON.stringify({ key, summary: { files: 2 } }),
);

const overloads = Array.from(
  { length: 23 },
  (_, i) => `public void Use(T${i} value) {}`,
);
const body = [
  "public void Run()",
  "{",
  ...Array.from({ length: 211 }, (_, i) => "  // step " + i),
  "}",
];
const type = ["class Fixture", "{", ...overloads, ...body, "}"];
await writeFile(join(dir, "Fixture.cs"), type.join("\r\n") + "\r\n");

const wide = [
  "public void Wide() {",
  "x".repeat(25000),
  "y".repeat(25000),
  "\u754c".repeat(17000),
  "}",
];
await writeFile(join(dir, "Wide.cs"), wide.join("\n"));

const query = (action, options = {}) =>
  inspect(
    cwd,
    file,
    "fixture",
    { source: "vanilla", action, target: "Fixture", ...options },
    true,
    undefined,
    root,
  );

for (const [action, expected] of [
  ["type", type],
  ["body", body],
]) {
  const page = async (options) =>
    (
      await query(action, {
        ...(action === "body" && { member: "Run" }),
        ...options,
      })
    ).split("\n");

  test(
    action + " counts only body lines and preserves the final page",
    async () => {
      const first = await page({ limit: 2, offset: 1 });
      assert.equal(first.at(-1), "Next page: offset=3.");
      assert.deepEqual(first.slice(2, -1), expected.slice(1, 3));
      const last = await page({ limit: 2, offset: expected.length - 2 });
      assert.deepEqual(last.slice(2), expected.slice(-2));
    },
  );

  test(
    action + " defaults to 200 and resumes after displayed lines",
    async () => {
      const first = await page();
      assert.equal(first.at(-1), "Next page: offset=200.");
      assert.deepEqual(first, await page({ limit: 200 }));
      assert.deepEqual((await page({ limit: 500 })).slice(2), expected);
      const last = await page({ offset: 200 });
      assert.deepEqual([...first.slice(2, -1), ...last.slice(2)], expected);
    },
  );
}

test("body exposes every overload beyond the first twenty", async () => {
  const first = await query("body", { member: "Use", limit: 40 });
  assert.ok(first.endsWith("\nNext page: offset=40."));
  const last = await query("body", { member: "Use", offset: 40 });
  assert.equal(
    last.split("\n")[1],
    "# Fixture.cs :: Use: 23 block(s) offset=40",
  );
  const lines = [
    ...first.split("\n").slice(2, -1),
    ...last.split("\n").slice(2),
  ];
  assert.equal(lines.join("\n"), overloads.join("\n\n"));
});

test("search still defaults to fifty hits", async () => {
  const result = await query("search", { target: "step" });
  assert.equal(result.match(/^\d+: /gm).length, 50);
  assert.ok(result.endsWith("\nNext page: offset=50."));
});

test("byte limits count complete lines and advance past one oversized line", async () => {
  const page = (offset) =>
    query("body", { target: "Wide", member: "Wide", offset });
  const first = await page(0);
  assert.ok(first.endsWith("\nNext page: offset=2."));
  assert.deepEqual(first.split("\n").slice(2, -1), wide.slice(0, 2));
  const long = await page(3);
  assert.ok(Buffer.byteLength("PASS: " + long) <= 48000);
  assert.ok(!long.includes("\ufffd"));
  assert.ok(long.endsWith("\nNext page: offset=4."));
  assert.deepEqual((await page(4)).split("\n").slice(2), ["}"]);
});
