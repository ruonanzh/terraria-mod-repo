import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { searchCode } from "../.pi/lib/decompile.ts";

const prefix = "PASS: vanilla build=27049944 files=1\n";

async function fixture(t, name, source) {
  const dir = await mkdtemp(join(tmpdir(), "code paging "));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, name), source);
  return dir;
}

test("limit one counts a path before source hits", async (t) => {
  const dir = await fixture(t, "Hit.cs", "hit first\nhit second");
  const page = (offset) => searchCode(dir, "hit", 1, 0, undefined, offset);
  assert.deepEqual((await page(0)).split("\n").slice(1), [
    "Path: " + join(dir, "Hit.cs"),
    "Next page: offset=1.",
  ]);
  assert.match(await page(1), /1: hit first\nNext page: offset=2\.$/);
  assert.match(await page(2), /2: hit second$/);
});

test("resumed search merges shared context and ends on an exact page", async (t) => {
  const dir = await fixture(t, "Hit.cs", "hit first\nshared\nhit second");
  const last = await searchCode(dir, "hit", 2, 1, undefined, 1);
  assert.deepEqual(last.split("\n").slice(1), [
    "Path: " + join(dir, "Hit.cs"),
    "1: hit first",
    "2- shared",
    "3: hit second",
  ]);
});

for (const [budget, padding] of [
  ["lines", ""],
  ["bytes", "\u754c".repeat(400)],
]) {
  test(
    "search resumes after visible hits within the " + budget + " budget",
    async (t) => {
      const hits = Array.from(
        { length: padding ? 45 : 80 },
        (_, i) => "hit " + i + padding,
      );
      const source = hits.map((hit) => "before\n" + hit + "\nafter").join("\n");
      const dir = await fixture(t, "Player.cs", source);
      let offset = 0;
      while (offset < hits.length) {
        const page = await searchCode(
          dir,
          "hit",
          80,
          1,
          undefined,
          offset,
          prefix,
        );
        const output = prefix + page;
        assert.ok(output.split("\n").length <= 200);
        assert.ok(Buffer.byteLength(output) <= 48000);
        const shown = [...page.matchAll(/^\d+: (.*)$/gm)].map((m) => m[1]);
        assert.ok(shown.length > 0);
        assert.deepEqual(shown, hits.slice(offset, offset + shown.length));
        offset += shown.length;
        if (offset < hits.length) {
          assert.equal(
            page.split("\n").at(-1),
            "Next page: offset=" + offset + ".",
          );
        } else {
          assert.doesNotMatch(page, /Next page/);
        }
      }
    },
  );
}

test("one oversized hit still advances to the next hit", async (t) => {
  const source = "hit " + "\u754c".repeat(17000) + "\nhit next";
  const dir = await fixture(t, "Player.cs", source);
  const first = await searchCode(dir, "hit", 2, 0, undefined, 0, prefix);
  assert.ok(Buffer.byteLength(prefix + first) <= 48000);
  assert.ok(first.endsWith("\nNext page: offset=1."));
  const last = await searchCode(dir, "hit", 2, 0, undefined, 1);
  assert.ok(last.endsWith("\n2: hit next"));
  assert.ok(!last.includes("1: hit"));
});

test("oversized context does not hide the hit", async (t) => {
  const source = "x".repeat(50000) + "\nhit first\nhit next";
  const dir = await fixture(t, "Player.cs", source);
  const first = await searchCode(dir, "hit", 1, 1);
  assert.ok(first.includes("\n2: hit first"));
  assert.ok(first.endsWith("\nNext page: offset=1."));
});
