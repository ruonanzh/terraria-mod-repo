// Example: replace frame 3 in a Fallen Star sheet. Use a 22 x 24 PNG.
// node reference/art/replace-frames.mjs original.png frame_3.png result.png
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { decodePng, encodePng } from "../../.pi/lib/art-png.ts";
import { assemble } from "../../.pi/lib/battle-art-tool.ts";

export function replaceFrames(original, replacement, index = 3) {
  const sheet = {
    columns: 1,
    rows: 8,
    step: [22, 26],
    sample: [22, 24],
    mapping: [{ to: index, source: "frame_3.png" }],
  };
  return assemble("item_sheet", sheet, original, undefined, () => replacement)
    .image;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [input, frame, output] = process.argv.slice(2);
  const load = (path) => decodePng(readFileSync(path));
  const result = replaceFrames(load(input), load(frame));
  writeFileSync(output, encodePng(result));
}
