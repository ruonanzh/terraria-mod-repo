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
  assert.match(text, /^PASS:/);
  assert.deepEqual(
    result.structuredContent.page,
    JSON.parse(text.match(/^# Page: (.+)/m)[1]),
  );
  assert.ok(Buffer.byteLength(text) <= 49152);
  return result.structuredContent;
}

for (const action of ["search", "strings"]) {
  async function page(limit, offset = 0) {
    const {
      rows,
      page: { next_offset: next, total },
    } = await query(action, limit, offset);
    assert.ok(total > 500);
    assert.ok(rows.length > 0 && rows.length <= limit);
    const end = offset + rows.length;
    if (end < total) assert.equal(next, end);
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
  const { target, rows, page } = await query(
    "members",
    5,
    2147483647,
    "Terraria.Player",
  );
  assert.equal(target, "Terraria.Player");
  assert.deepEqual(rows, []);
  assert.deepEqual(page, {
    offset: 2147483647,
    returned: 0,
    next_offset: null,
  });
});
