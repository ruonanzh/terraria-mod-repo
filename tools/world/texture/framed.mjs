import { readFileSync } from "node:fs";
import terrain from "../../../docs/game-data/terrain-frames.json" with { type: "json" };
import { placements } from "../../scene/placements.ts";

const tracks = new Map();
const rows = readFileSync(new URL("../../../docs/game-data/tracks.tsv", import.meta.url), "utf8");
for (const row of rows.trimEnd().split(/\r?\n/).slice(1)) {
  const [id, , left, right, end] = row.split("\t");
  tracks.set(Number(id), { left, right, end });
}

function furnitureRects(id, sheet) {
  const rects = new Map();
  for (const layout of placements(id, sheet, terrain.furniture)) {
    layout.frames.flat().forEach(([x, y], i) => rects.set(x + "," + y, layout.rects[i]));
  }
  return rects;
}

// Minecart.TrackColors prefers the paint on the side where the routes split.
const level = { Top: -1, Middle: 0, Bottom: 1, None: 0 };
function branchPaint(tiles, x, y, route, other) {
  function color(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= tiles.width || ty >= tiles.height) return;
    const tile = tiles.getTile(tx, ty);
    if (tile.blockId === 314) return tile.blockColor;
  }
  const left = color(x - 1, y + level[route.left]);
  const right = color(x + 1, y + level[route.right]);
  if (route.left === other.left) return right || left;
  if (route.right === other.right) return left || right;
  if (!right || !left) return left;
  return level[route.right] <= level[route.left] ? right : left;
}

// Draw in the normal tile pass so walls, foreground sprites and lighting
// keep their order. Return false to use the original renderer.
export function framedPainter(ctx, view, zoom, tiles, loadSheet) {
  const cache = new Map();
  const px = zoom / 16;
  function draw(sheet, x, y, [sx, sy, w, h, top = 0]) {
    const left = (x - view.x) * zoom - (w - 16) * px / 2;
    const upper = (y - view.y) * zoom + top * px;
    const dx = Math.round(left), dy = Math.round(upper);
    ctx.drawImage(sheet, sx, sy, w, h, dx, dy,
      Math.round(left + w * px) - dx, Math.round(upper + h * px) - dy);
  }
  return (id, sheet, fx, fy, x, y) => {
    if (id === 314) {
      // DrawTile_MinecartTrack draws the alternate route under the main one.
      const front = tracks.get(fx), back = tracks.get(fy);
      function layer(route, other) {
        const paint = route && other && branchPaint(tiles, x, y, route, other);
        return paint ? loadSheet("tiles", id, paint) : sheet;
      }
      const base = layer(front, back), alternate = layer(back, front);
      if (back) draw(alternate, x, y, terrain.tracks[fy]);
      if (front) draw(base, x, y, terrain.tracks[fx]);
      for (const [route, image] of [[back, alternate], [front, base]]) {
        if (route?.left === "Bottom") draw(image, x, y + 1, terrain.tracks[36]);
        if (route?.right === "Bottom") draw(image, x, y + 1, terrain.tracks[37]);
      }
      if (front?.end === "Bumper") draw(base, x, y - 1, terrain.tracks[39]);
      if (front?.end === "Bouncy") draw(base, x, y - 1, terrain.tracks[38]);
      return true;
    }
    if (!terrain.furniture[id]) return false;
    if (!cache.has(id)) cache.set(id, furnitureRects(id, sheet));
    const rect = cache.get(id).get(fx + "," + fy);
    if (!rect) return false;
    draw(sheet, x, y, rect);
    return true;
  };
}
