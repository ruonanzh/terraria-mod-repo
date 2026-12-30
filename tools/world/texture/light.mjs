// Approximate neutral daylight and a few common indoor lights. This grid is
// local to the preview. It does not run the game lighting engine.
const lightPadding = 16;

// TileLightScanner.ApplySurfaceLight, using neutral daylight.
const stainedGlass = [
  [0.9, 0.15, 0.9],
  [0.9, 0.9, 0.15],
  [0.15, 0.15, 0.9],
  [0.15, 0.9, 0.15],
  [0.9, 0.15, 0.15],
  [0.6, 0.6, 0.6],
];

function emission(tile) {
  const { blockId, frameX = 0, frameY = 0 } = tile;
  switch (blockId) {
    case 4:
      return frameX < 66 ? [1.37, 1.07, 0.71] : null;
    case 33:
      return frameX === 0 ? [1, 0.95, 0.65] : null;
    case 42:
      return frameX === 0 ? [0.7, 0.65, 0.55] : null;
    case 34:
      return frameX % 108 < 54 ? [1, 0.95, 0.8] : null;
    case 93: // Floor lamps
      return frameX === 0 ? [1, 0.97, 0.85] : null;
    case 405:
      return frameX % 108 === 18 && frameY % 36 === 18 ? [1.52, 0.64, 0.29] : null;
  }
}

export function shade(ctx, rect, zoom, tiles, cellAt, types, surface) {
  // For large crops keep at most one lighting sample per output pixel.
  const step = Math.max(1, Math.ceil(1 / zoom)),
    pad = Math.ceil(lightPadding / step);
  const width = Math.ceil(rect.width / step) + pad * 2,
    height = Math.ceil(rect.height / step) + pad * 2;
  const plane = width * height;
  const grid = new Float32Array(plane * 3),
    fall = new Float32Array(plane);
  for (let x = 0; x < width; x++) {
    const tx = rect.x + (x - pad) * step;
    for (let y = 0; y < height; y++) {
      const i = y * width + x,
        ty = rect.y + (y - pad) * step;
      if (tx < 0 || ty < 0 || tx >= tiles.width || ty >= tiles.height) continue;
      const tile = cellAt(tx, ty),
        id = tile.blockId;
      const solid = types.solid[id] && !tile.actuated && id !== 54;
      fall[i] = (solid ? 0.56 : 0.91) ** step;
      const rgb = emission(tile);
      const day = !solid && ty <= surface && (tile.liquidAmount ?? 0) < 200;
      const sun = day && (!tile.wallId || tile.wallId === 21) ? 1 : 0;
      const glass = day && stainedGlass[tile.wallId - 88];
      for (let c = 0; c < 3; c++) grid[i + c * plane] = Math.max(rgb?.[c] ?? 0, glass?.[c] ?? sun);
    }
  }
  // Two vertical/horizontal passes, as in LightMap.Blur. Light decays
  // when it leaves a cell. Sources combine by channel maximum.
  function sweep(start, stride, length) {
    for (let n = 1, i = start; n < length; n++, i += stride) {
      const decay = fall[i];
      for (let j = i; j < grid.length; j += plane) grid[j + stride] = Math.max(grid[j + stride], grid[j] * decay);
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let x = 0; x < width; x++) {
      sweep(x, width, height);
      sweep(plane - width + x, -width, height);
    }
    for (let y = 0; y < plane; y += width) {
      sweep(y, 1, width);
      sweep(y + width - 1, -1, width);
    }
  }
  const pixels = ctx.rgba;
  // Interpolate the samples and keep a small amount of ambient light.
  for (let y = 0; y < ctx.height; y++) {
    const v = y / (zoom * step) + pad - 0.5,
      iy = Math.floor(v),
      dy = v - iy;
    for (let x = 0; x < ctx.width; x++) {
      const u = x / (zoom * step) + pad - 0.5,
        ix = Math.floor(u),
        dx = u - ix;
      for (let c = 0; c < 3; c++) {
        const j = iy * width + ix + plane * c,
          k = 4 * (y * ctx.width + x) + c;
        const l =
          (grid[j] * (1 - dx) + grid[j + 1] * dx) * (1 - dy) +
          (grid[j + width] * (1 - dx) + grid[j + width + 1] * dx) * dy;
        pixels[k] = Math.min(255, Math.round(pixels[k] * Math.max(0.115, Math.min(1, l * 1.2))));
      }
    }
  }
}
