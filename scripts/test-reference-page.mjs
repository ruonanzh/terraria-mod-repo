import assert from "node:assert/strict";
import test from "node:test";
import * as code from "../.pi/lib/decompile.ts";

const label = "vanilla fixture Game.dll hash";
const targets = ["void Game.Item.Use()", "void Game.Item.Use(int)"];
const page = (rows, total, offset = 0) =>
  code.referencePage(label, "call", offset, { targets, rows, total });

test("reference pages report all overloads and only the displayed groups and sites", () => {
  const rows = [
    { text: "caller A", sites: 3 },
    { text: "caller B", sites: 2 },
  ];
  assert.equal(
    page(rows, 7, 4),
    [
      label,
      "# Target: void Game.Item.Use()",
      "# Target: void Game.Item.Use(int)",
      "# Access: call",
      "# References: groups_returned=2, sites_returned=5 (sum of count on this page)",
      "# Page: returned=2, total=7, offset=4, next_offset=6",
      "caller A",
      "caller B",
      "Next page: offset=6.",
    ].join("\n"),
  );
  const last = page(rows, 6, 4);
  assert.match(last, /next_offset=none\ncaller A\ncaller B$/);
  assert.match(
    page([], 0),
    /NOTE: Zero static references do not prove the member is unused\.$/,
  );
  assert.doesNotMatch(page([], 7, 7), /NOTE:|Next page:/);
});

for (const padding of ["", "x".repeat(500)]) {
  test(
    padding
      ? "reference groups resume at the byte limit"
      : "headers do not consume reference groups",
    () => {
      const rows = Array.from({ length: 210 }, (_, i) => ({
        text: "caller " + i + padding,
        sites: i + 1,
      }));
      const output = "PASS: " + page(rows, 216, 5);
      assert.ok(Buffer.byteLength(output) <= 48000);
      const shown = output.match(/^caller /gm).length;
      if (padding) assert.ok(shown > 0 && shown < rows.length);
      else assert.equal(shown, rows.length);
      const sites = rows
        .slice(0, shown)
        .reduce((sum, row) => sum + row.sites, 0);
      assert.ok(
        output.includes(
          `# References: groups_returned=${shown}, sites_returned=${sites} (sum of count on this page)`,
        ),
      );
      assert.ok(
        output.includes(
          `# Page: returned=${shown}, total=216, offset=5, next_offset=${5 + shown}`,
        ),
      );
      assert.ok(output.endsWith(`Next page: offset=${5 + shown}.`));
    },
  );
}

test("past the last reference group differs from an unused member", () => {
  const past = page([], 7, 10);
  assert.ok(past.endsWith("next_offset=none\nNo more results at offset=10."));
  assert.doesNotMatch(page([], 0, 10), /No more results/);
});

test("an oversized reference group keeps its count, target and continuation", () => {
  const positions = Array.from(
    { length: 8000 },
    (_, i) => "IL_" + i.toString(16).toUpperCase().padStart(4, "0"),
  ).join(",");
  const text = "CALL method count=8000 " + positions + " -> METHOD target";
  const output = "PASS: " + page([{ text, sites: 8000 }], 2);
  assert.ok(Buffer.byteLength(output) <= 48000);
  assert.ok(output.includes("count=8000 IL_0000,IL_0001"));
  assert.ok(output.includes(" -> METHOD target"));
  assert.ok(
    output.endsWith(
      "NOTE: IL offsets for this group were truncated to fit the output limit.\nNext page: offset=1.",
    ),
  );
});
