import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { forkSource } from "../.pi/lib/decompile.ts";

async function fixture(t, name, source) {
  const dir = await mkdtemp(join(tmpdir(), "code paging "));
  t.after(() => rm(dir, { force: true, recursive: true }));
  await writeFile(join(dir, name), source);
  return (args = {}) => {
    const { content, structuredContent: r } = forkSource(dir, "fixture", {
      action: "search",
      target: "hit",
      ...args,
    });
    const text = content[0].text;
    assert.match(text, /^PASS: modder fixture /);
    assert.ok(Buffer.byteLength(text) <= 49152);
    assert(!text.includes("\uFFFD"));
    assert.equal(r.status, "PASS");
    if (r.page) {
      assert.deepEqual(r.page, JSON.parse(text.match(/^# Page: (.+)/m)[1]));
      assert.equal(r.rows.length, r.page.returned);
      for (const row of r.rows) assert.equal(row.path, join(dir, name));
    }
    return r;
  };
}
test("Core search includes paths before code lines and merges adjacent context", async (t) => {
  const find = await fixture(t, "Hit.cs", "hit first\nshared\nhit second");
  const first = find({ limit: 1 });
  assert.equal(first.rows[0].line, 0);
  assert.equal(first.page.next_offset, 1);
  const next = find({ offset: 1, context: 1 });
  assert.equal(next.context.length, 1);
  assert.deepEqual(next.context[0].lines, ["shared"]);
  assert.deepEqual(
    next.rows.map((r) => r.line),
    [1, 3],
  );
  assert.equal(next.page.next_offset, null);
  for (const args of [{ offset: 3 }, { target: "no matches" }]) {
    assert.equal(find(args).page.next_offset, null);
    assert.deepEqual(find(args).rows, []);
  }
});
for (const size of [0, 90, 400])
  test(
    "Core pages return every hit through the byte limit, padding=" + size,
    async (t) => {
      const hits = Array.from(
        { length: 610 },
        (_, i) => "hit " + i + "\u754c".repeat(size),
      );
      const find = await fixture(
        t,
        "Player.cs",
        hits.map((x) => "before\n" + x + "\nafter").join("\n"),
      );
      const seen = [];
      do {
        const r = find({ limit: 600, context: 1, offset: seen.length });
        assert.ok(r.rows.length > 0);
        if (!size && !seen.length) {
          assert.equal(r.rows.length, 600);
          assert.equal(r.context.flatMap((c) => c.lines).length, 1200);
        }
        seen.push(...r.rows.map((r) => r.text));
        assert.equal(
          r.page.next_offset,
          seen.length < hits.length ? seen.length : null,
        );
      } while (seen.length < hits.length);
      assert.deepEqual(seen, hits);
    },
  );
test("Core search advances after oversized matches and drops oversized context", async (t) => {
  const find = await fixture(
    t,
    "Player.cs",
    "hit " + "\u754c".repeat(18000) + "\nhit next",
  );
  assert.equal(find().page.next_offset, 1);
  assert.equal(find({ offset: 1, context: 1 }).rows[0].text, "hit next");
});
