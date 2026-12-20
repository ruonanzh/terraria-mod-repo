import assert from "node:assert/strict";
import test from "node:test";
import { inspectPage } from "../.pi/lib/inspect-page.ts";

test("an exact final page needs no footer", () => {
  const rows = (n) => Array(n).fill("x").join("\n");
  assert.equal(inspectPage(5, 200, false, rows), rows(200));
  assert.equal(
    inspectPage(5, 200, true, rows),
    rows(199) + "\nNext page: offset=204.",
  );
  assert.equal(
    inspectPage(0, 0, false, () => "0 matches"),
    "0 matches",
  );
});

test("count the prefix and footer in the UTF-8 budget", () => {
  const row = "\u732b".repeat(15998);
  assert.equal(
    inspectPage(0, 1, false, () => row),
    row,
  );
  const render = (n, capped) =>
    String(capped) + "\n" + "\u732b".repeat(n * 8000);
  assert.equal(
    inspectPage(6, 2, false, render),
    render(1, true) + "\nNext page: offset=7.",
  );
});

test("drop oversized context before clipping the first hit", () => {
  const render = (n, capped, compact) =>
    compact ? "hit" : "line\n".repeat(250);
  assert.equal(inspectPage(8, 2, false, render), "hit\nNext page: offset=9.");
});

test("one oversized record advances safely at both limits", () => {
  for (const row of [
    "\u732b".repeat(20000),
    "row\n".repeat(210),
    "x".repeat(47570) + "\na".repeat(209),
    "x".repeat(47520) + "\na".repeat(209),
  ]) {
    const result = "PASS: " + inspectPage(8, 1, true, () => row);
    assert.ok(Buffer.byteLength(result) <= 48000);
    assert.ok(result.split("\n").length <= 200);
    assert.doesNotMatch(result, /\uFFFD/);
    assert.match(result, /truncated.*\nNext page: offset=9\.$/);
  }
});
