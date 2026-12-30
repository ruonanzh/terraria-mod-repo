import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { editLine, brushBounds, editsAllowReload } = require("../editors/world_editor/edit-gestures.js");

assert.deepEqual(editLine({ x: 1, y: 1 }, { x: 5, y: 3 }), [
  { x: 2, y: 2 }, { x: 3, y: 2 }, { x: 4, y: 3 }, { x: 5, y: 3 },
]);
assert.deepEqual(editLine({ x: 1, y: 1 }, { x: 1, y: 1 }), []);
assert.deepEqual(editLine({ x: 2, y: 3 }, { x: 2, y: 1 }), [{ x: 2, y: 2 }, { x: 2, y: 1 }]);
assert.deepEqual(brushBounds({ x: 0, y: 4 }, 3, { width: 5, height: 5 }), { x: 0, y: 3, width: 2, height: 2 });
assert.deepEqual(brushBounds({ x: 3, y: 4 }, 2, { width: 5, height: 5 }), { x: 2, y: 3, width: 2, height: 2 });
assert.deepEqual(brushBounds({ x: 0, y: 4 }, 1, { width: 5, height: 5 }), { x: 0, y: 4, width: 1, height: 1 });
assert.deepEqual(brushBounds({ x: 0, y: 0 }, 200, { width: 5, height: 5 }), { x: 0, y: 0, width: 5, height: 5 });
assert.equal(editsAllowReload(false, 1, false), false);
assert.equal(editsAllowReload(true, 0, false), false);
assert.equal(editsAllowReload(false, 0, true), false);
assert.equal(editsAllowReload(false, 0, false), true);
console.log("World edit gesture tests passed.");
