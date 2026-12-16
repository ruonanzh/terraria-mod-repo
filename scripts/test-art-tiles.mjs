import test from "node:test";
import assert from "node:assert/strict";
import { layout } from "../.pi/lib/art-layout.ts";
test("tile spacing and variable furniture row heights allow missing trailing padding", () => {
  const sheet = {
    build: "1.4.4.9+2026.10.3.1",
    template: "tile",
    columns: 2,
    rows: 3,
    step: [18, 18],
    sample: [16, 16],
  };
  assert.deepEqual(layout("static", sheet, 34, 52).cells[5], [18, 36, 16, 16]);
  const furniture = {
    ...sheet,
    template: "furniture",
    rowHeights: [16, 16, 18],
  };
  assert.deepEqual(
    layout("static", furniture, 34, 54).cells[5],
    [18, 36, 16, 18],
  );
  assert.throws(
    () => layout("static", { ...furniture, columns: 3 }, 34, 54),
    /BOUNDS/,
  );
});
