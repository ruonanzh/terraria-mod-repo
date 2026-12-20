import assert from "node:assert/strict";
import { test as nodeTest } from "node:test";
import { existsSync } from "node:fs";
import register from "../.pi/extensions/inspect-game-api.ts";
import { inspectionInput } from "../.pi/lib/decompile.ts";

const { file } = inspectionInput(process.cwd(), "vanilla");
const test = file && existsSync(file) ? nodeTest : nodeTest.skip;

let tool;
register({ registerTool: (value) => (tool = value) });

async function query(action, limit, offset = 0, target = "Item") {
  const result = await tool.execute(
    "paging",
    { source: "vanilla", action, target, limit, offset },
    undefined,
    undefined,
    { cwd: process.cwd() },
  );
  const text = result.content[0].text;
  assert.ok(text.startsWith("PASS: vanilla "));
  return text.trimEnd();
}

for (const action of ["search", "strings"]) {
  async function page(limit, offset = 0) {
    const text = await query(action, limit, offset);
    const lines = text.split("\n");
    assert.ok(lines.length <= limit + 3, `${lines.length} lines`);
    assert.ok(Buffer.byteLength(text) <= 48000);
    assert.ok(
      !/more lines truncated|--offset/.test(text),
      "unexpected truncation or CLI offset",
    );
    const [, header, ...rows] = lines;
    const total = Number(
      header.match(/\((\d+) (?:match\(es\)|string\(s\))\)/)?.[1],
    );
    assert.ok(total > 500, header);
    const next = rows.at(-1)?.match(/^Next page: offset=(\d+)\.$/);
    if (next) rows.pop();
    assert.ok(rows.length > 0 && rows.length <= limit);
    const end = offset + rows.length;
    if (end < total) assert.equal(Number(next?.[1]), end);
    else {
      assert.equal(end, total);
      assert.ok(!next);
    }
    return { rows, total, end };
  }

  for (const limit of [1, 5, 200, 500]) {
    test(`${action} counts records at limit ${limit}`, async () => {
      const { rows } = await page(limit);
      if (limit <= 200) assert.equal(rows.length, limit);
      else assert.ok(rows.length > 200);
    });
  }

  test(`${action} continues across the output cap and stops at the last record`, async () => {
    const first = await page(500);
    const second = await page(5, first.end);
    const overlap = await page(5, first.end - 1);
    assert.deepEqual(overlap.rows, [
      first.rows.at(-1),
      ...second.rows.slice(0, 4),
    ]);
    const tail = await page(5, first.total - 1);
    assert.equal(tail.rows.length, 1);
  });
}

test("members keeps the title at the maximum offset without wrapping", async () => {
  const lines = (
    await query("members", 5, 2147483647, "Terraria.Player")
  ).split("\n");
  assert.match(lines[1], /members of Terraria\.Player/);
  assert.equal(lines.length, 3);
  assert.equal(lines[2], "No more results at offset=2147483647.");
});
