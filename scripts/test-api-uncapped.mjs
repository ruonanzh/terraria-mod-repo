import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import register from "../.pi/extensions/inspect-game-api.ts";
import { inspectionInput } from "../.pi/lib/decompile.ts";

const { file, build } = inspectionInput(process.cwd(), "vanilla");
const live = file && existsSync(file) ? test : test.skip;
let tool;
register({ registerTool: (value) => (tool = value) });

async function query(args) {
  const result = await tool.execute(
    "uncapped",
    { source: "vanilla", ...args },
    undefined,
    undefined,
    { cwd: process.cwd() },
  );
  const text = result.content[0].text;
  assert.ok(text.startsWith("PASS: vanilla "));
  assert.ok(Buffer.byteLength(text) <= 48000);
  assert.ok(!/more lines truncated|--offset|output truncated/.test(text));
  return text.split("\n");
}

test("the API schema accepts a 600-record request", () => {
  const { limit } = tool.parameters.properties ?? tool.parameters;
  assert.ok(((limit.inner ?? limit).maximum ?? Infinity) >= 600);
});

for (const action of ["search", "strings"]) {
  live(`${action} returns 600 short records without a probe cap`, async () => {
    const rows = (await query({ action, target: "a", limit: 600 })).slice(2);
    assert.ok(rows.pop() === "Next page: offset=600.");
    assert.equal(rows.length, 600);
    const overlap = await query({ action, target: "a", offset: 499, limit: 2 });
    assert.ok(rows[499] === overlap[2] && rows[500] === overlap[3]);
  });
}

live("long signatures resume at the actual UTF-8 page boundary", async () => {
  const args = { action: "search", target: "Item" };
  const rows = (await query({ ...args, limit: 600 })).slice(2);
  const next = rows.pop();
  assert.ok(rows.length > 0 && rows.length < 600);
  assert.ok(next === `Next page: offset=${rows.length}.`);
  const overlap = await query({ ...args, offset: rows.length - 1, limit: 2 });
  const resumed = await query({ ...args, offset: rows.length, limit: 1 });
  assert.ok(rows.at(-1) === overlap[2] && overlap[3] === resumed[2]);
});

live(
  "NPC.AI reports every IL position in its Main.player read group",
  { skip: !build?.includes("27049944") },
  async () => {
    const lines = await query({
      action: "references",
      target: "Terraria.Main",
      member: "player",
      access: "read",
      offset: 174,
      limit: 1,
    });
    const row = lines.find((line) =>
      line.startsWith("READ System.Void Terraria.NPC.AI() "),
    );
    assert.ok(row);
    const count = Number(row.match(/ count=(\d+) /)?.[1]);
    assert.ok(count > 16);
    const positions = row.match(/IL_[0-9A-F]+/g) ?? [];
    assert.equal(positions.length, count);
    assert.equal(new Set(positions).size, count);
  },
);
