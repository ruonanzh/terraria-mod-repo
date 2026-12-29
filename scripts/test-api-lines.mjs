import assert from "node:assert/strict";
import { test as nodeTest } from "node:test";
import { existsSync } from "node:fs";
import register from "../.pi/extensions/inspect-game-api.ts";
import { inspectionInput } from "../.pi/lib/decompile.ts";

const { file } = inspectionInput(process.cwd(), "vanilla");
const test = file && existsSync(file) ? nodeTest : nodeTest.skip;
let tool;
register({ registerTool: (value) => (tool = value) });

async function query(action, limit, offset = 0, small = false) {
  const target = small
    ? "Terraria.DataStructures.EntitySource_ItemUse"
    : action === "members"
      ? "Terraria.Player"
      : "Terraria.MessageBuffer";
  const member = !small && action !== "members" ? "GetData" : undefined;
  const result = await tool.execute(
    "lines",
    { source: "vanilla", action, target, member, limit, offset },
    undefined,
    undefined,
    { cwd: process.cwd() },
  );
  const text = result.content[0].text;
  const [label, source, header, page, ...rows] = text.split(/\r?\n/);
  assert.match(label, /^PASS:/);
  assert.match(source, /vanilla/);
  const kind = { members: "members of", decompile: "decompile", il: "IL" }[
    action
  ];
  assert.ok(
    header.startsWith(
      `## Terraria.exe - ${kind} ${target}${member ? "." + member : ""}`,
    ),
  );
  const metadata = JSON.parse(page.slice("# Page: ".length));
  assert.deepEqual(metadata, result.structuredContent.page);
  assert.equal(rows.length, metadata.returned);
  return { text, rows, next: metadata.next_offset };
}

test("the default API page returns 400 body lines before continuing", async () => {
  const first = await query("il", undefined);
  assert.equal(first.rows.length, 400);
  assert.equal(first.next, 400);
  const second = await query("il", 5, 400);
  const combined = await query("il", 405);
  assert.ok(
    [...first.rows, ...second.rows].join("\n") === combined.rows.join("\n"),
  );
});

test("MessageBuffer.GetData IL advances at offset 500", async () => {
  const first = await query("il", 5);
  const later = await query("il", 5, 500);
  assert.ok(first.rows.join("\n") !== later.rows.join("\n"));
  assert.equal(later.next, 505);
});

for (const action of ["members", "decompile", "il"]) {
  test(`${action} returns five consecutive body lines per page`, async () => {
    const first = await query(action, 5);
    assert.equal(first.rows.length, 5);
    assert.equal(first.next, 5);
    const second = await query(action, 5, first.next);
    assert.equal(second.rows.length, 5);
    assert.equal(second.next, 10);
    const both = await query(action, 10);
    assert.ok(
      [...first.rows, ...second.rows].join("\n") === both.rows.join("\n"),
    );
  });

  test(`${action} respects the output cap and resumes after displayed lines`, async () => {
    const page = await query(action, 500);
    assert.ok(page.text.split("\n").length <= 504);
    assert.ok(Buffer.byteLength(page.text) <= 49152);
    assert.ok(page.rows.length >= 200);
    assert.equal(page.next, page.rows.length);
  });

  test(`${action} ends on the last body line without a continuation`, async () => {
    const full = await query(action, 100, 0, true);
    assert.ok(!full.next && full.rows.length > 1 && full.rows.length < 100);
    const last = await query(action, 5, full.rows.length - 1, true);
    assert.equal(last.rows.length, 1);
    assert.ok(last.rows[0] === full.rows.at(-1));
    assert.ok(!last.next);
  });
}

test("API empty later pages retain the header and explain the offset", async () => {
  for (const action of ["members", "decompile", "il"]) {
    const last = await query(action, 10, 99999, true);
    assert.deepEqual(last.rows, []);
    assert.ok(!last.next);
  }
});
