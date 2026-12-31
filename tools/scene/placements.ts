import { readFileSync } from "node:fs";

type OffsetMap = { offsets: number[][]; index: string };
type TileObject = {
  id: number;
  styles: { style: number; frames: [number, number][][] }[];
};

// World frames can wrap into a different row or column in the PNG.
// Both tables use the same placement and cell order.
export function placements(
  id: number,
  { width, height }: { width: number; height: number },
  furniture: Record<number, OffsetMap>,
) {
  if (!furniture[id]) return [];
  const objects: Record<string, TileObject> = JSON.parse(
    readFileSync(new URL("../../docs/game-data/tile-objects.json", import.meta.url), "utf8"),
  );
  const object = Object.values(objects).find((o) => o.id === id);
  if (!object) return [];
  const { offsets, index } = furniture[id];
  const choices = Buffer.from(index, "base64");
  let i = 0;
  const result = [];
  for (const style of object.styles) {
    const rects = style.frames.flat().map(([x, y]) => {
      const offset = offsets[choices[i++]];
      if (!offset) return;
      const [dx, dy, w, h, top] = offset;
      return [x + dx, y + dy, w, h, top];
    });
    if (rects.some((r) => !r || r[0] < 0 || r[1] < 0 || r[0]+r[2] > width || r[1]+r[3] > height)) continue;
    result.push({ ...style, rects: rects as number[][] });
  }
  return result;
}
