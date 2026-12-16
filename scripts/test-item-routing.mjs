import test from "node:test";
import assert from "node:assert/strict";
import { layout } from "../.pi/lib/art-layout.ts";
import {
  normalizeItemParams as route,
  validateItemPreview,
} from "../.pi/lib/art-item-preview.ts";

test("single items enable views and keep explicit held and grip settings", () => {
  for (const action of ["refs", "generate", "process", "recolor", "check"]) {
    const input = Object.freeze({ type: "item", action });
    assert.deepEqual(route(input), { type: "static", action, itemPreview: {} });
    const itemPreview = { held: false, grip: [2, 3] };
    const result = route({ ...input, itemPreview });
    assert.deepEqual(result.itemPreview, itemPreview);
    validateItemPreview(result, 3, 4);
    assert.throws(
      () => validateItemPreview(result, 3, 3),
      /INVALID_ITEM_PREVIEW/,
    );
  }
});

test("food uses the three-row layout and accepts mapping or states alone", () => {
  for (const action of ["check", "assemble", "refs"]) {
    const result = route({ type: "food", action });
    assert.equal(result.type, "item_sheet");
    assert.deepEqual(result.sheet, { template: "food" });
    assert.equal(layout(result.type, result.sheet, 8, 24).cells.length, 3);
  }
  for (const sheet of [
    { mapping: [{ to: 1, from: 0 }] },
    { states: [{ name: "held", frames: [1] }] },
    { template: "food" },
  ]) {
    const result = route({
      type: "food",
      action: "assemble",
      sheet: Object.freeze(sheet),
    });
    assert.deepEqual(result.sheet, { ...sheet, template: "food" });
  }
});

test("reject ambiguous item routes before dispatch", () => {
  for (const input of [
    { type: "item", action: "assemble" },
    { type: "item", action: "generate", sheet: { template: "star" } },
    { type: "item", action: "generate", video: "submit" },
    { type: "item", action: "generate", itemPreview: null },
    { type: "food", action: "check", sheet: { template: "star" } },
    { type: "food", action: "check", sheet: null },
    { type: "food", action: "check", video: "submit" },
    ...["generate", "process", "recolor"].map((action) => ({
      type: "food",
      action,
    })),
    ...["check", "assemble"].map((action) => ({ type: "item_sheet", action })),
  ])
    assert.throws(
      () => route(input),
      /INVALID_|SHEET_REQUIRED|TEMPLATE_TYPE_MISMATCH/,
    );
});

test("existing sheet, static and non-item calls remain unchanged", () => {
  for (const input of [
    { type: "item_sheet", action: "check", sheet: { template: "food" } },
    { type: "item_sheet", action: "refs" },
    { type: "item_sheet", action: "generate" },
    { type: "static", action: "check", itemPreview: {} },
    { type: "npc", action: "check" },
  ])
    assert.deepEqual(route(input), input);
});
