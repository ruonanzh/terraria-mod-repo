import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import register from "../.pi/extensions/inspect-game-api.ts";
import { inspectionInput } from "../.pi/lib/decompile.ts";

let tool;
register({ registerTool: (value) => (tool = value) });
const { file } = inspectionInput(process.cwd(), "vanilla");
const live = file && existsSync(file) ? test : test.skip;

async function query(args) {
  const result = await tool.execute(
    "symbols",
    { source: "vanilla", ...args },
    undefined,
    undefined,
    { cwd: process.cwd() },
  );
  return result.content[0].text;
}

live(
  "search distinguishes NewItem overloads and preserves generic arguments",
  async () => {
    const text = await query({ action: "search", target: "NewItem" });
    const signatures =
      text.match(
        /^ +method System\.Int32 Terraria\.Item\.NewItem\(Terraria\.DataStructures\.IEntitySource source, .*\)$/gm,
      ) ?? [];
    assert.ok(new Set(signatures).size >= 2);
    assert.ok(
      signatures.some((s) =>
        s.includes("System.Nullable<Microsoft.Xna.Framework.Vector2> velocity"),
      ),
    );
  },
);

live("members qualifies fields with the declaring type", async () => {
  const target = "Terraria.DataStructures.EntitySource_ItemUse";
  const text = await query({ action: "members", target });
  assert.ok(text.includes("field Terraria.Item " + target + ".Item"));
});

for (const [target, member, access, expected] of [
  [
    "Terraria.Player",
    "statLife",
    "read",
    "FIELD System.Int32 Terraria.Player.statLife",
  ],
  [
    "Terraria.Player",
    "statLife",
    "write",
    "FIELD System.Int32 Terraria.Player.statLife",
  ],
  [
    "Terraria.Item",
    "NewItem",
    "call",
    "METHOD System.Int32 Terraria.Item.NewItem(",
  ],
]) {
  live(`references filters ${target}.${member} by ${access}`, async () => {
    const text = await query({
      action: "references",
      target,
      member,
      access,
      limit: 2,
    });
    const rows = text
      .split("\n")
      .filter((line) =>
        /^(READ|WRITE|ADDRESS|CALL|NEW|METHOD_REF) /.test(line),
      );
    assert.equal(rows.length, 2);
    for (const row of rows) {
      assert.ok(row.startsWith(access.toUpperCase() + " "));
      assert.match(row, / count=[1-9]\d* IL_[0-9A-F]+/);
      assert.ok(row.includes(" -> " + expected));
    }
  });
}

live("property references resume at the next caller group", async () => {
  const args = {
    action: "references",
    target: "Terraria.Item",
    member: "IsAir",
    access: "read",
  };
  const first = await query({ ...args, limit: 2 });
  const next = await query({ ...args, limit: 1, offset: 1 });
  const rows = first.match(/^READ .+$/gm);
  assert.equal(rows?.length, 2);
  assert.match(
    rows[1],
    / -> PROPERTY System\.Boolean Terraria\.Item\.get_IsAir\(\)$/,
  );
  assert.deepEqual(next.match(/^READ .+$/gm), [rows[1]]);
});

live("constructor calls include newobj sites", async () => {
  const text = await query({
    action: "references",
    target: "Terraria.Item",
    member: ".ctor",
    access: "call",
    limit: 5,
  });
  assert.ok(
    /^NEW .* -> METHOD System\.Void Terraria\.Item\.\.ctor\(/m.test(text),
  );
});

test("references requires both names and validates the selected source", async () => {
  const args = {
    action: "references",
    target: "Terraria.Player",
    member: "statLife",
  };
  for (const invalid of [
    { source: "other" },
    { target: "" },
    { member: "" },
    { access: "unknown" },
    { action: "search", access: "read" },
  ])
    await assert.rejects(query({ ...args, ...invalid }), /INVALID_ARGUMENT/);
});
