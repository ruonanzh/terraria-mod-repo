// tileSprites.ts
var NO_TILE = 65535;
var ACTUATED = 8;
var LIQUID = 16;
var UNKNOWN_FRAME = 255;
var tileType = (chunk, i) => chunk.data.getUint16(i * chunk.stride, true);
var flagsOf = (chunk, i) => chunk.data.getUint8(i * chunk.stride + 8);
var tilePaint = (chunk, i) => chunk.data.getUint8(i * chunk.stride + 9);
var wallPaint = (chunk, i) => chunk.stride >= 16 ? chunk.data.getUint8(i * chunk.stride + 14) : 0;
var wallOf = (chunk, i) => chunk.data.getUint16(i * chunk.stride + 6, true);
function blockFrame(up, down, left, right, variant) {
  const v = variant;
  if (up && down && left && right) return [1 + v, 1];
  if (!up && down && left && right) return [1 + v, 0];
  if (up && !down && left && right) return [1 + v, 2];
  if (up && down && !left && right) return [0, v];
  if (up && down && left && !right) return [4, v];
  if (!up && down && !left && right) return [2 * v, 3];
  if (!up && down && left && !right) return [1 + 2 * v, 3];
  if (up && !down && !left && right) return [2 * v, 4];
  if (up && !down && left && !right) return [1 + 2 * v, 4];
  if (up && down && !left && !right) return [5, v];
  if (!up && !down && left && right) return [6 + v, 4];
  if (!up && down && !left && !right) return [6 + v, 0];
  if (up && !down && !left && !right) return [6 + v, 3];
  if (!up && !down && !left && right) return [9, v];
  if (!up && !down && left && !right) return [12, v];
  return [9 + v, 3];
}
var variantAt = (x, y) => ((x * 73856093 ^ y * 19349663) >>> 0) % 3;
var LIQUID_STYLE = [-1, 1, 11, 14];
var LIQUID_ALPHA = [0.55, 0.95, 0.85, 0.7];
var WATER_BIOME = {
  23: 2,
  25: 2,
  112: 2,
  163: 2,
  398: 2,
  400: 2,
  // corruzione
  60: 3,
  61: 3,
  62: 3,
  74: 3,
  // giungla
  109: 4,
  116: 4,
  117: 4,
  164: 4,
  402: 4,
  403: 4,
  // consacrato
  147: 5,
  148: 5,
  161: 5,
  162: 5,
  200: 5,
  // neve e ghiaccio
  53: 6,
  396: 6,
  397: 6,
  // deserto
  199: 10,
  203: 10,
  234: 10,
  399: 10,
  401: 10
  // cremisi
};
var SAND = 53;
var OCEAN_ZONE = 380;
var TREE = 5;
var TREE_TOPS = { 583: 22, 584: 23, 585: 24, 586: 25, 587: 26, 588: 27, 589: 28, 596: 29, 616: 30, 634: 31 };
var isTree = (type) => type === TREE || TREE_TOPS[type] !== void 0;
var treeVariant = (ground, y, surface) => {
  if (ground === 23 || ground === 661) return 0;
  if (ground === 60) return y <= surface ? 1 : 5;
  if (ground === 109 || ground === 492) return 2;
  if (ground === 147) return 3;
  if (ground === 199 || ground === 662) return 4;
  if (ground === 70) return 6;
  return -1;
};
var TOPS_BY_VARIANT = { [-1]: 0, 0: 1, 1: 2, 2: 3, 3: 4, 4: 5, 5: 13, 6: 14 };
var PALM = 323;
var PLATFORMS = /* @__PURE__ */ new Set([19, 427, 435, 436, 437, 438, 439]);
var SLOPE_FRAMES = /* @__PURE__ */ new Set([421, 422]);
var BLOCKS_STAIRS = /* @__PURE__ */ new Set([54, 328, 386, 387, 459, 541]);
var NO_SLOPE_DRAW = /* @__PURE__ */ new Set([137, 138, 235, 388, 476, 630, 631, 664, 665, 711, 712, 713, 714, 715, 716, 723, 726]);
var PALM_GROUND = { 53: 0, 234: 1, 116: 2, 112: 3 };
var MUSHROOM = 72;
var hex = (color) => `#${color.toString(16).padStart(6, "0")}`;
function drawSprites(ctx, view, screen, grid, source) {
  const { types, vanilla } = source;
  const { chunkWidth: cw, chunkHeight: ch } = grid;
  const tileSprite = (type) => type !== NO_TILE && (vanilla || type >= types.vanillaTiles);
  const wallSprite = (wall) => wall !== 0 && (vanilla || wall >= types.vanillaWalls);
  const z = view.zoom;
  const x0 = Math.max(0, Math.floor(view.x) - 1);
  const y0 = Math.max(0, Math.floor(view.y) - 1);
  const x1 = Math.min(grid.worldWidth - 1, Math.ceil(view.x + screen.w / z) + 1);
  const y1 = Math.min(grid.worldHeight - 1, Math.ceil(view.y + screen.h / z) + 1);
  const cols = x1 - x0 + 1;
  ctx.imageSmoothingEnabled = false;
  const at = (x, y) => {
    const chunk = source.chunk(Math.floor(x / cw), Math.floor(y / ch));
    return chunk ? [chunk, y % ch * chunk.width + x % cw] : null;
  };
  const rect = (x, y) => {
    const sx = Math.round((x - view.x) * z);
    const sy = Math.round((y - view.y) * z);
    return { sx, sy, w: Math.round((x + 1 - view.x) * z) - sx, h: Math.round((y + 1 - view.y) * z) - sy };
  };
  const hasWall = (x, y) => {
    if (x < 0 || y < 0 || x >= grid.worldWidth || y >= grid.worldHeight) return true;
    const t = at(x, y);
    return !t || wallOf(t[0], t[1]) !== 0;
  };
  const blockAt = (chunk, i) => tileType(chunk, i) !== NO_TILE && (flagsOf(chunk, i) & ACTUATED) === 0;
  const waterStyles = /* @__PURE__ */ new Map();
  const waterStyle = (x, y) => {
    const key = (y >> 3) * 4096 + (x >> 3);
    const hit = waterStyles.get(key);
    if (hit !== void 0) return hit;
    const counts = /* @__PURE__ */ new Map();
    for (let dy = -12; dy <= 12; dy += 2) {
      for (let dx = -12; dx <= 12; dx += 2) {
        const t = at(x + dx, y + dy);
        if (!t) continue;
        const type = tileType(t[0], t[1]);
        if (type === SAND && (x < OCEAN_ZONE || x > grid.worldWidth - OCEAN_ZONE)) continue;
        const style2 = WATER_BIOME[type];
        if (style2 !== void 0) counts.set(style2, (counts.get(style2) ?? 0) + 1);
      }
    }
    let style = y > grid.rock ? 8 : y > grid.surface ? 7 : 0;
    let best = 3;
    for (const [s, n] of counts) {
      if (n > best) {
        best = n;
        style = s;
      }
    }
    if (style === 6 && y > grid.surface) style = 12;
    waterStyles.set(key, style);
    return style;
  };
  const liquidOf = (chunk, i) => {
    if (!vanilla || chunk.stride < 14 || !(flagsOf(chunk, i) & LIQUID)) return null;
    const amount = chunk.data.getUint8(i * chunk.stride + 13);
    const type = chunk.data.getUint8(i * chunk.stride + 12);
    return amount > 0 && type < 4 ? { type, amount } : null;
  };
  const coveredAt = (x, y) => {
    const above = y > 0 ? at(x, y - 1) : null;
    if (!above) return false;
    if (liquidOf(above[0], above[1])) return true;
    return blockAt(above[0], above[1]) && !!types.solid[tileType(above[0], above[1])];
  };
  const liquidBehind = (x, y, chunk, i) => {
    if (!vanilla || (flagsOf(chunk, i) & 7) === 0 || !blockAt(chunk, i)) return null;
    for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0]]) {
      const n = at(x + dx, y + dy);
      const liquid = n && liquidOf(n[0], n[1]);
      if (n && liquid) return { tile: n, liquid, covered: dy === -1 || coveredAt(x + dx, y) };
    }
    return null;
  };
  const tileSheet = (chunk, i) => {
    if (!blockAt(chunk, i)) return null;
    const type = tileType(chunk, i);
    return tileSprite(type) ? source.sheet("tiles", type, tilePaint(chunk, i)) : null;
  };
  const wallSheet = (chunk, i) => {
    const wall = wallOf(chunk, i);
    if (!wallSprite(wall) || flagsOf(chunk, i) & LIQUID && !liquidOf(chunk, i)) return null;
    if (blockAt(chunk, i) && !tileSheet(chunk, i)) return null;
    return source.sheet("walls", wall, wallPaint(chunk, i));
  };
  const pixelAround = (x, y, match) => {
    for (let r = 1; r <= 3; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const t = at(x + dx, y + dy);
          if (!t || !t[0].pixels || !match(t[0], t[1])) continue;
          return t[0].pixels[t[1]];
        }
      }
    }
    return null;
  };
  const airAround = (x, y) => pixelAround(x, y, (chunk, i) => !blockAt(chunk, i) && wallOf(chunk, i) === 0 && !(flagsOf(chunk, i) & LIQUID));
  const liquidAround = (x, y) => pixelAround(x, y, (chunk, i) => tileType(chunk, i) === NO_TILE && wallOf(chunk, i) === 0 && liquidOf(chunk, i) !== null);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const t = at(x, y);
      if (!t) continue;
      const [chunk, i] = t;
      if (!(tileSheet(chunk, i) || liquidOf(chunk, i)) || wallSheet(chunk, i)) continue;
      if (types.solid[tileType(chunk, i)] && (flagsOf(chunk, i) & 7) === 0 && [[0, -1], [0, 1], [-1, 0], [1, 0]].every(([dx, dy]) => {
        const n = at(x + dx, y + dy);
        return n !== null && blockAt(n[0], n[1]);
      })) continue;
      let fill = airAround(x, y);
      if (fill === null && (liquidOf(chunk, i) || liquidBehind(x, y, chunk, i))) fill = liquidAround(x, y);
      if (fill === null) continue;
      const { sx, sy, w, h } = rect(x, y);
      ctx.fillStyle = hex(fill);
      ctx.fillRect(sx, sy, w, h);
    }
  }
  const wallDrawn = new Uint8Array(cols * (y1 - y0 + 1));
  let walls = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const t = at(x, y);
      if (!t) continue;
      const [chunk, i] = t;
      const sheet = wallSheet(chunk, i);
      if (!sheet) continue;
      let col = chunk.stride >= 12 ? chunk.data.getUint8(i * chunk.stride + 10) : UNKNOWN_FRAME;
      let row = chunk.stride >= 12 ? chunk.data.getUint8(i * chunk.stride + 11) : UNKNOWN_FRAME;
      if (col === UNKNOWN_FRAME || row === UNKNOWN_FRAME) {
        ;
        [col, row] = blockFrame(hasWall(x, y - 1), hasWall(x, y + 1), hasWall(x - 1, y), hasWall(x + 1, y), variantAt(x, y));
      }
      if (col * 36 + 32 > sheet.naturalWidth || row * 36 + 32 > sheet.naturalHeight) continue;
      const { sx, sy, w, h } = rect(x, y);
      ctx.drawImage(sheet, col * 36, row * 36, 32, 32, sx - w / 2, sy - h / 2, w * 2, h * 2);
      wallDrawn[(y - y0) * cols + (x - x0)] = 1;
      walls++;
    }
  }
  if (walls > 0) {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const k = (y - y0) * cols + (x - x0);
        if (wallDrawn[k]) continue;
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++) {
          for (let dx = -1; dx <= 1 && !near; dx++) {
            const nx = x + dx - x0;
            const ny = y + dy - y0;
            if (nx >= 0 && ny >= 0 && nx < cols && ny <= y1 - y0 && wallDrawn[ny * cols + nx]) near = true;
          }
        }
        if (!near) continue;
        const t = at(x, y);
        if (!t || !t[0].pixels) continue;
        const [chunk, i] = t;
        const liquid = (flagsOf(chunk, i) & LIQUID) !== 0 && !liquidOf(chunk, i);
        if (!liquid && (!blockAt(chunk, i) || tileSheet(chunk, i))) continue;
        const { sx, sy, w, h } = rect(x, y);
        ctx.fillStyle = hex(chunk.pixels[i]);
        ctx.fillRect(sx, sy, w, h);
      }
    }
  }
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const t = at(x, y);
      if (!t) continue;
      const own = liquidOf(t[0], t[1]);
      const behind = own ? null : liquidBehind(x, y, t[0], t[1]);
      const liquid = own ?? behind?.liquid;
      if (!liquid) continue;
      const style = LIQUID_STYLE[liquid.type] >= 0 ? LIQUID_STYLE[liquid.type] : waterStyle(x, y);
      const sheet = source.sheet("liquids", style);
      if (!sheet) continue;
      const covered = behind ? behind.covered : coveredAt(x, y);
      const { sx, sy, w, h } = rect(x, y);
      ctx.globalAlpha = LIQUID_ALPHA[liquid.type];
      if (covered) {
        ctx.drawImage(sheet, 0, 8, 16, 8, sx, sy, w, h);
      } else {
        const level = Math.max(1, Math.round(liquid.amount / 255 * 16));
        const dh = Math.max(1, Math.round(h * level / 16));
        ctx.drawImage(sheet, 0, 0, 16, level, sx, sy + h - dh, w, dh);
      }
      ctx.globalAlpha = 1;
    }
  }
  const same = (x, y, type) => {
    if (x < 0 || y < 0 || x >= grid.worldWidth || y >= grid.worldHeight) return true;
    const t = at(x, y);
    if (!t) return true;
    return tileType(t[0], t[1]) === type && (flagsOf(t[0], t[1]) & ACTUATED) === 0;
  };
  const treeGround = (x, y, trunk) => {
    for (let k = 0; k < 64 && y + k < grid.worldHeight; k++) {
      const t = at(x, y + k);
      if (!t) return -1;
      const type = tileType(t[0], t[1]);
      if (type !== trunk) return type;
    }
    return -1;
  };
  const trunkX = (x, fx, fy) => {
    if (fx === 66 && fy <= 45) x++;
    if (fx === 88 && fy >= 66 && fy <= 110) x--;
    if (fy >= 198) return fx === 66 ? x - 1 : fx === 44 ? x + 1 : x;
    if (fy >= 132) return fx === 22 ? x - 1 : fx === 44 ? x + 1 : x;
    return x;
  };
  const palmBiome = (x, y) => {
    const base = PALM_GROUND[treeGround(x, y, PALM)] ?? 0;
    return x > OCEAN_ZONE && x < grid.worldWidth - OCEAN_ZONE ? base + 4 : base;
  };
  for (let y = y0 - 1; y < y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const t = at(x, y);
      if (!t) continue;
      const [chunk, i] = t;
      const type = tileType(chunk, i);
      const slope = (flagsOf(chunk, i) & 7) - 1;
      if (!PLATFORMS.has(type) || slope !== 1 && slope !== 2) continue;
      const next = at(slope === 1 ? x + 1 : x - 1, y + 1);
      if (!next) continue;
      const nextType = tileType(next[0], next[1]);
      const nextShape = flagsOf(next[0], next[1]) & 7;
      if (nextType === NO_TILE || !(types.solid[nextType] || PLATFORMS.has(nextType)) || nextShape === 1 || nextShape === (slope === 1 ? 3 : 2)) continue;
      const below = at(x, y + 1);
      if (below) {
        const belowType = tileType(below[0], below[1]);
        const belowShape = flagsOf(below[0], below[1]) & 7;
        if (belowType !== NO_TILE && (belowShape === 0 || belowShape === (slope === 1 ? 5 : 4)) && BLOCKS_STAIRS.has(belowType)) continue;
      }
      const sheet = tileSheet(chunk, i);
      if (!sheet) continue;
      const fy = chunk.data.getInt16(i * chunk.stride + 4, true);
      const fx = PLATFORMS.has(nextType) && nextShape === 0 ? slope === 1 ? 324 : 306 : slope === 1 ? 198 : 162;
      if (fy < 0 || fx + 16 > sheet.naturalWidth || fy + 16 > sheet.naturalHeight) continue;
      const { sx, sy, w, h } = rect(x, y + 1);
      ctx.drawImage(sheet, fx, fy, 16, 16, sx, sy, w, h);
    }
  }
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const t = at(x, y);
      if (!t) continue;
      const [chunk, i] = t;
      const sheet = tileSheet(chunk, i);
      if (!sheet) continue;
      const type = tileType(chunk, i);
      const flags = flagsOf(chunk, i);
      let fx = chunk.data.getInt16(i * chunk.stride + 2, true);
      let fy = chunk.data.getInt16(i * chunk.stride + 4, true);
      if (types.frameImportant[type] && source.drawFramed?.(type, sheet, fx, fy, x, y)) continue;
      if (fx < 0 || fy < 0 && type !== PALM) {
        if (types.frameImportant[type]) continue;
        const [col, row] = blockFrame(same(x, y - 1, type), same(x, y + 1, type), same(x - 1, y, type), same(x + 1, y, type), variantAt(x, y));
        fx = col * 18;
        fy = row * 18;
      }
      if (vanilla && (isTree(type) || type === PALM)) {
        let trunk = sheet;
        let srcY = fy;
        let shift = 0;
        if (type === TREE) {
          const variant = treeVariant(treeGround(trunkX(x, fx, fy), y, TREE), y, grid.surface);
          if (variant >= 0) trunk = source.sheet("trunks", variant, tilePaint(chunk, i));
        } else if (type === PALM) {
          const biome = palmBiome(x, y);
          srcY = biome * 22;
          shift = fy;
          const paint = tilePaint(chunk, i);
          if (paints(paint)) trunk = source.sheet("tiles", PALM, paint, biome);
        }
        if (!trunk || fx + 20 > trunk.naturalWidth || srcY + 20 > trunk.naturalHeight) continue;
        const px2 = z / 16;
        ctx.drawImage(trunk, fx, srcY, 20, 20, Math.round((x - view.x) * z + (shift - 2) * px2), Math.round((y - view.y) * z), Math.round(20 * px2), Math.round(20 * px2));
        continue;
      }
      if (fx + 16 > sheet.naturalWidth || fy + 16 > sheet.naturalHeight) continue;
      const { sx, sy, w, h } = rect(x, y);
      const shape = flags & 7;
      if (shape === 1) ctx.drawImage(sheet, fx, fy, 16, 8, sx, sy + Math.round(h / 2), w, h - Math.round(h / 2));
      else if (shape > 1 && !PLATFORMS.has(type) && !SLOPE_FRAMES.has(type) && !NO_SLOPE_DRAW.has(type)) drawSlope(ctx, sheet, fx, fy, shape - 1, (x - view.x) * z, (y - view.y) * z, z / 16);
      else ctx.drawImage(sheet, fx, fy, 16, 16, sx, sy, w, h);
    }
  }
  if (!vanilla) return;
  const px = z / 16;
  const put = (sheet, sx, sy, w, h, x, y, dx, dy) => ctx.drawImage(sheet, sx, sy, w, h, Math.round((x - view.x) * z + dx * px), Math.round((y - view.y) * z + dy * px), Math.round(w * px), Math.round(h * px));
  for (let y = y0; y <= Math.min(grid.worldHeight - 1, y1 + 7); y++) {
    for (let x = Math.max(0, x0 - 5); x <= Math.min(grid.worldWidth - 1, x1 + 5); x++) {
      const t = at(x, y);
      if (!t) continue;
      const [chunk, i] = t;
      const type = tileType(chunk, i);
      if (!isTree(type) && type !== PALM && type !== MUSHROOM) continue;
      if ((flagsOf(chunk, i) & ACTUATED) !== 0) continue;
      const fx = chunk.data.getInt16(i * chunk.stride + 2, true);
      const fy = chunk.data.getInt16(i * chunk.stride + 4, true);
      if (type === MUSHROOM) {
        if (fx < 36) continue;
        const sheet2 = source.sheet("shroomtops", 0, tilePaint(chunk, i));
        if (sheet2) put(sheet2, Math.min(2, Math.floor(fy / 18)) * 62, 0, 60, 42, x, y, -22, -26);
        continue;
      }
      if (type === PALM) {
        if (fx < 88 || fx > 132) continue;
        const variant2 = fx === 110 ? 1 : fx === 132 ? 2 : 0;
        const biome = palmBiome(x, y);
        const oasis = biome >= 4;
        const [style2, w, h, offX, offY] = oasis ? [21, 114, 98, 48, 2] : [15, 80, 80, 32, 0];
        const sheet2 = source.sheet("treetops", style2, tilePaint(chunk, i), biome);
        if (sheet2) put(sheet2, variant2 * (w + 2), (oasis ? biome - 4 : biome) * (h + 2), w, h, x, y, fy - offX, 16 + offY - h);
        continue;
      }
      if (fy < 198 || fx !== 22 && fx !== 44 && fx !== 66) continue;
      const variant = fy >= 242 ? 2 : fy >= 220 ? 1 : 0;
      const top = fx === 22;
      const style = type === TREE ? TOPS_BY_VARIANT[treeVariant(treeGround(trunkX(x, fx, fy), y, TREE), y, grid.surface)] : TREE_TOPS[type];
      const sheet = source.sheet(top ? "treetops" : "treebranches", style, tilePaint(chunk, i));
      if (!sheet) continue;
      if (top) {
        const stride = style === 3 ? 82 : sheet.naturalWidth / 3;
        const w = stride - 2;
        const h = sheet.naturalHeight - 2;
        put(sheet, variant * stride, 0, w, h, x, y, 8 - w / 2, 16 - h);
      } else {
        const stride = sheet.naturalWidth / 2;
        const w = stride - 2;
        const left = fx === 44;
        put(sheet, left ? 0 : stride, variant * stride, w, w, x, y, left ? 16 - w : 0, 8 - w / 2);
      }
    }
  }
}
var SHADOW = 29;
var NEGATIVE = 30;
var ILLUMINANT = 31;
var PAINTS = 31;
var paints = (paint) => paint > 0 && paint <= PAINTS && paint !== ILLUMINANT;
var group = (minHue, maxHue, minSat, maxSat, offset, invert) => ({ minHue, maxHue, minSat, maxSat, offset, invert });
var G = {
  dirt: group(0.03, 0.08, 0.38, 0.53, 0, true),
  mud: group(0.42, 0.55, 0.2, 0.27, 0.5, true),
  purity: group(1 / 6, 5 / 6, 0, 1, 0, false),
  corruption: group(0.5, 1, 0.27, 1, 0, false),
  hallow: group(0, 1, 0, 0.34, 0, true),
  snow: group(0, 0.06944445, 0, 1, 0, false),
  crimson: group(1 / 3, 2 / 3, 0, 1, 0, true),
  mushroom: group(0.5, 5 / 6, 0, 1, 0, false),
  cherry: group(5 / 6, 1, 0, 1, 0, false),
  willow: group(0, 0.025, 0, 1, 0, true),
  gem: group(0, 1, 0, 0.0027777778, 0, true),
  palmPurity: group(0.15277778, 0.25, 0.88, 1, 0, false),
  palmCorruption: group(0, 1, 0.4, 1, 0, false),
  palmCrimson: group(1 / 3, 0.5277778, 0, 1, 0.5, false),
  palmHallow: group(0.5, 0.6111111, 0, 1, 0, false)
};
var WOOD = [G.purity, G.corruption, G.purity, G.hallow, G.snow, G.crimson, G.purity, G.mushroom];
var PALMS = [G.palmPurity, G.palmCrimson, G.palmHallow, G.palmCorruption];
var FOLIAGE = [
  G.purity,
  G.corruption,
  G.purity,
  G.hallow,
  G.snow,
  G.crimson,
  G.purity,
  G.purity,
  G.purity,
  G.purity,
  G.purity,
  G.purity,
  G.snow,
  G.purity,
  G.mushroom,
  "palm",
  G.snow,
  G.snow,
  G.snow,
  G.hallow,
  G.hallow,
  "palm",
  G.gem,
  G.gem,
  G.gem,
  G.gem,
  G.gem,
  G.gem,
  G.gem,
  G.cherry,
  G.willow
];
var GRASS = /* @__PURE__ */ new Set([0, 2, 23, 109, 199, 477, 492, 633]);
function paintGroup(kind, type, style = -1) {
  if (kind === "trunks") return WOOD[type + 1] ?? G.purity;
  if (kind === "treetops" || kind === "treebranches") {
    const g = FOLIAGE[type] ?? G.dirt;
    return g === "palm" ? PALMS[style] ?? PALMS[style - 4] ?? G.purity : g;
  }
  if (kind !== "tiles") return null;
  if (GRASS.has(type)) return G.dirt;
  if (type === 59 || type === 60 || type === 70) return G.mud;
  if (type === 5) return WOOD[style + 1] ?? G.purity;
  if (type === 323) return PALMS[style] ?? PALMS[style - 4] ?? G.purity;
  if (type >= 583 && type <= 589) return G.gem;
  if (type === 595 || type === 596) return G.cherry;
  if (type === 615 || type === 616 || type === 634) return G.willow;
  return null;
}
function hueSat(r, g, b) {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return [0, 0];
  const h = Math.max(r >= max ? 6 + (g - b) / d : 0, g >= max ? 2 + (b - r) / d : 0, b >= max ? 4 + (r - g) / d : 0) * SIXTH;
  return [h - Math.floor(h), d / max];
}
var SIXTH = Math.fround(0.166667);
function paintPixels(data, paint, group2 = null, wall = false) {
  if (!paints(paint)) return;
  const deep = paint >= 13 && paint <= 24;
  const PATTERN = [[0, 2, 2], [0, 1, 2], [0, 0, 2], [1, 0, 2], [2, 0, 2], [2, 0, 1], [2, 0, 0], [2, 1, 0], [2, 2, 0], [1, 2, 0], [0, 2, 0], [0, 2, 1]];
  const pattern = paint <= 24 ? PATTERN[(paint - 1) % 12] : null;
  const special = group2 && paint <= 12 ? group2 : null;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] / 255;
    if (alpha === 0) continue;
    const r = data[i] / 255 * alpha;
    const g = data[i + 1] / 255 * alpha;
    const b = data[i + 2] / 255 * alpha;
    if (special) {
      const [hue, sat] = hueSat(r, g, b);
      const h = hue + special.offset - Math.floor(hue + special.offset);
      const inside = sat >= special.minSat && sat <= special.maxSat && h >= special.minHue && h <= special.maxHue;
      if (inside === special.invert) continue;
    }
    const M = Math.max(r, g, b);
    const m = Math.min(r, g, b);
    let out;
    if (pattern) {
      const lo = deep ? m * 0.4 : m;
      const v = [M, (M + lo) / 2, lo];
      out = [v[pattern[0]], v[pattern[1]], v[pattern[2]]];
    } else if (paint === 25) {
      out = [(M + m) * 0.15, (M + m) * 0.15, (M + m) * 0.15];
    } else if (paint === 26) {
      const w = (0.7 * M + 0.3 * m) * (2 - (M + m) / 2);
      out = [w, w, w];
    } else if (paint === 27) {
      out = [(M + m) / 2, (M + m) / 2, (M + m) / 2];
    } else if (paint === 28) {
      out = [M, M * 0.7, M * 0.49];
    } else if (paint === SHADOW) {
      out = [(M + m) * 0.025, (M + m) * 0.025, (M + m) * 0.025];
    } else if (paint === NEGATIVE) {
      out = M === 0 ? [r, g, b] : wall ? [Math.max(0, 0.75 - 2 * r), Math.max(0, 0.75 - 2 * g), Math.max(0, 0.75 - 2 * b)] : [1 - r, 1 - g, 1 - b];
    } else {
      continue;
    }
    data[i] = out[0] / alpha * 255;
    data[i + 1] = out[1] / alpha * 255;
    data[i + 2] = out[2] / alpha * 255;
  }
}
function drawSlope(ctx, sheet, fx, fy, slope, x, y, px) {
  const put = (srcX, srcY, w, h, dx, dy) => {
    const sx = Math.round(x + dx * px);
    const sy = Math.round(y + dy * px);
    ctx.drawImage(sheet, fx + srcX, fy + srcY, w, h, sx, sy, Math.round(x + (dx + w) * px) - sx, Math.round(y + (dy + h) * px) - sy);
  };
  for (let q = 0; q < 8; q++) {
    const col = slope === 1 || slope === 3 ? q * 2 : 14 - q * 2;
    if (slope <= 2) put(col, 0, 2, 14 - q * 2, col, q * 2);
    else put(col, q * 2, 2, 16 - q * 2, col, 0);
  }
  const row = slope <= 2 ? 14 : 0;
  put(0, row, 16, 2, 0, row);
}

// xnb.ts
var XnbError = class extends Error {
};
var WINDOW_BITS = 16;
var POSITION_SLOTS = 32;
var MAIN_ELEMENTS = 256 + POSITION_SLOTS * 8;
var LENGTH_ELEMENTS = 249;
var PRETREE_ELEMENTS = 20;
var ALIGNED_ELEMENTS = 8;
var MAX_BITS = 16;
var EXTRA_BITS = [];
var POSITION_BASE = [];
for (let i = 0, j = 0; i < 52; i += 2) {
  EXTRA_BITS[i] = EXTRA_BITS[i + 1] = j;
  if (i !== 0 && j < 17) j++;
}
for (let i = 0, j = 0; i < 52; i++) {
  POSITION_BASE[i] = j;
  j += 1 << EXTRA_BITS[i];
}
var Bits = class {
  constructor(data, pos, end) {
    this.data = data;
    this.pos = pos;
    this.end = end;
  }
  data;
  pos;
  end;
  buffer = 0;
  left = 0;
  fill(n) {
    while (this.left < n) {
      const word = this.pos + 1 < this.end ? this.data[this.pos] | this.data[this.pos + 1] << 8 : 0;
      this.pos += 2;
      this.buffer = (this.buffer | word << 16 - this.left) >>> 0;
      this.left += 16;
    }
  }
  peek16() {
    this.fill(16);
    return this.buffer >>> 16;
  }
  remove(n) {
    this.buffer = this.buffer << n >>> 0;
    this.left -= n;
  }
  read(n) {
    if (n === 0) return 0;
    if (n > 16) return this.read(16) << n - 16 | this.read(n - 16);
    this.fill(n);
    const v = this.buffer >>> 32 - n;
    this.remove(n);
    return v;
  }
  /** Riparte da un byte (dopo i dati di un blocco non compresso). */
  restart() {
    this.buffer = 0;
    this.left = 0;
  }
  /** Per i blocchi non compressi: si buttano i bit rimasti della parola corrente. */
  align() {
    this.fill(16);
    if (this.left > 16) this.pos -= 2;
    this.buffer = 0;
    this.left = 0;
  }
};
function buildTable(lengths, count) {
  const table = new Int32Array(1 << MAX_BITS).fill(-1);
  const perLength = new Array(MAX_BITS + 1).fill(0);
  for (let s = 0; s < count; s++) perLength[lengths[s]]++;
  perLength[0] = 0;
  const next = new Array(MAX_BITS + 2).fill(0);
  for (let len = 1, code = 0; len <= MAX_BITS; len++) {
    code = code + perLength[len - 1] << 1;
    next[len] = code;
  }
  for (let s = 0; s < count; s++) {
    const len = lengths[s];
    if (!len) continue;
    const code = next[len]++;
    const from = code << MAX_BITS - len;
    const to = code + 1 << MAX_BITS - len;
    if (to > table.length) throw new XnbError("Invalid Huffman tree");
    table.fill(s << 5 | len, from, to);
  }
  return table;
}
function decode(bits, table) {
  const entry = table[bits.peek16()];
  if (entry < 0) throw new XnbError("Invalid Huffman code");
  bits.remove(entry & 31);
  return entry >> 5;
}
var Lzx = class {
  constructor(out) {
    this.out = out;
  }
  out;
  mainLengths = new Uint8Array(MAIN_ELEMENTS);
  lengthLengths = new Uint8Array(LENGTH_ELEMENTS);
  alignedLengths = new Uint8Array(ALIGNED_ELEMENTS);
  mainTable = null;
  lengthTable = null;
  alignedTable = null;
  r0 = 1;
  r1 = 1;
  r2 = 1;
  started = false;
  blockType = 0;
  blockRemaining = 0;
  blockLength = 0;
  /** Lunghezze dei codici, come differenze rispetto al blocco precedente, codificate con il pre-albero. */
  readLengths(bits, lengths, first, last) {
    const pre = new Uint8Array(PRETREE_ELEMENTS);
    for (let i = 0; i < PRETREE_ELEMENTS; i++) pre[i] = bits.read(4);
    const table = buildTable(pre, PRETREE_ELEMENTS);
    for (let x = first; x < last; ) {
      const z = decode(bits, table);
      if (z === 17) {
        for (let y = bits.read(4) + 4; y > 0 && x < last; y--) lengths[x++] = 0;
      } else if (z === 18) {
        for (let y = bits.read(5) + 20; y > 0 && x < last; y--) lengths[x++] = 0;
      } else if (z === 19) {
        let y = bits.read(1) + 4;
        let v = lengths[x] - decode(bits, table);
        if (v < 0) v += 17;
        for (; y > 0 && x < last; y--) lengths[x++] = v;
      } else {
        let v = lengths[x] - z;
        if (v < 0) v += 17;
        lengths[x++] = v;
      }
    }
  }
  /** Decomprime un pezzo (`data[pos..end)`) scrivendo `size` byte a partire da `at`. Restituisce la fine. */
  chunk(data, pos, end, at, size) {
    const out = this.out;
    const bits = new Bits(data, pos, end);
    if (!this.started) {
      if (bits.read(1)) throw new XnbError("LZX with E8 translation: not supported");
      this.started = true;
    }
    let o = at;
    const target = at + size;
    if (target > out.length) throw new XnbError("Decompressed data beyond the declared size");
    while (o < target) {
      if (this.blockRemaining === 0) {
        if (this.blockType === 3) {
          if (this.blockLength & 1) bits.pos++;
          bits.restart();
        }
        this.blockType = bits.read(3);
        const hi = bits.read(16);
        const lo = bits.read(8);
        this.blockRemaining = this.blockLength = hi << 8 | lo;
        if (this.blockType === 2) {
          for (let i = 0; i < ALIGNED_ELEMENTS; i++) this.alignedLengths[i] = bits.read(3);
          this.alignedTable = buildTable(this.alignedLengths, ALIGNED_ELEMENTS);
        }
        if (this.blockType === 1 || this.blockType === 2) {
          this.readLengths(bits, this.mainLengths, 0, 256);
          this.readLengths(bits, this.mainLengths, 256, MAIN_ELEMENTS);
          this.mainTable = buildTable(this.mainLengths, MAIN_ELEMENTS);
          this.readLengths(bits, this.lengthLengths, 0, LENGTH_ELEMENTS);
          this.lengthTable = buildTable(this.lengthLengths, LENGTH_ELEMENTS);
        } else if (this.blockType === 3) {
          bits.align();
          if (bits.pos + 12 > end) throw new XnbError("Truncated LZX block");
          const view = new DataView(data.buffer, data.byteOffset + bits.pos, 12);
          this.r0 = view.getUint32(0, true);
          this.r1 = view.getUint32(4, true);
          this.r2 = view.getUint32(8, true);
          bits.pos += 12;
        } else {
          throw new XnbError(`Invalid LZX block type (${this.blockType})`);
        }
      }
      let run = Math.min(this.blockRemaining, target - o);
      this.blockRemaining -= run;
      if (this.blockType === 3) {
        if (bits.pos + run > end) throw new XnbError("Truncated LZX block");
        out.set(data.subarray(bits.pos, bits.pos + run), o);
        bits.pos += run;
        o += run;
        continue;
      }
      const aligned = this.blockType === 2;
      while (run > 0) {
        const main = decode(bits, this.mainTable);
        if (main < 256) {
          out[o++] = main;
          run--;
          continue;
        }
        const element = main - 256;
        let length = element & 7;
        if (length === 7) length += decode(bits, this.lengthTable);
        length += 2;
        let offset = element >> 3;
        if (offset > 2) {
          const extra = EXTRA_BITS[offset];
          if (!aligned) {
            offset = offset !== 3 ? POSITION_BASE[offset] - 2 + bits.read(extra) : 1;
          } else {
            let value = POSITION_BASE[offset] - 2;
            if (extra > 3) value += (bits.read(extra - 3) << 3) + decode(bits, this.alignedTable);
            else if (extra === 3) value += decode(bits, this.alignedTable);
            else if (extra > 0) value += bits.read(extra);
            else value = 1;
            offset = value;
          }
          this.r2 = this.r1;
          this.r1 = this.r0;
          this.r0 = offset;
        } else if (offset === 0) {
          offset = this.r0;
        } else if (offset === 1) {
          offset = this.r1;
          this.r1 = this.r0;
          this.r0 = offset;
        } else {
          offset = this.r2;
          this.r2 = this.r0;
          this.r0 = offset;
        }
        if (offset > o || offset > 1 << WINDOW_BITS) throw new XnbError("LZX distance before the start of the data");
        if (o + length > out.length) throw new XnbError("Decompressed data beyond the declared size");
        for (let k = 0; k < length; k++, o++) out[o] = out[o - offset];
        run -= length;
      }
      if (run < 0) {
        if (-run > this.blockRemaining) throw new XnbError("LZX copy beyond the end of the block");
        this.blockRemaining += run;
      }
    }
    return o;
  }
};
function inflateXnb(file, size) {
  const out = new Uint8Array(size);
  const lzx = new Lzx(out);
  let pos = 14;
  let o = 0;
  while (pos < file.length && o < size) {
    let hi = file[pos];
    let lo = file[pos + 1];
    pos += 2;
    let block = hi << 8 | lo;
    let frame = 32768;
    if (hi === 255) {
      frame = lo << 8 | file[pos];
      hi = file[pos + 1];
      lo = file[pos + 2];
      pos += 3;
      block = hi << 8 | lo;
    }
    if (block === 0 || frame === 0) break;
    if (pos + block > file.length) throw new XnbError("Truncated .xnb file");
    o = lzx.chunk(file, pos, pos + block, o, Math.min(frame, size - o));
    pos += block;
  }
  if (o !== size) throw new XnbError("Incomplete .xnb data");
  return out;
}
var Reader = class {
  constructor(data, pos = 0) {
    this.data = data;
    this.pos = pos;
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }
  data;
  pos;
  view;
  u8() {
    if (this.pos >= this.data.length) throw new XnbError("Truncated .xnb data");
    return this.data[this.pos++];
  }
  i32() {
    if (this.pos + 4 > this.data.length) throw new XnbError("Truncated .xnb data");
    const v = this.view.getInt32(this.pos, true);
    this.pos += 4;
    return v;
  }
  varint() {
    let v = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const b = this.u8();
      v |= (b & 127) << shift;
      if (!(b & 128)) return v;
    }
    throw new XnbError("Invalid integer in the .xnb");
  }
  string() {
    const length = this.varint();
    if (this.pos + length > this.data.length) throw new XnbError("Truncated .xnb data");
    const s = new TextDecoder().decode(this.data.subarray(this.pos, this.pos + length));
    this.pos += length;
    return s;
  }
  bytes(n) {
    if (n < 0 || this.pos + n > this.data.length) throw new XnbError("Truncated .xnb data");
    const v = this.data.subarray(this.pos, this.pos + n);
    this.pos += n;
    return v;
  }
};
function readXnbTexture(file) {
  if (file.length < 10 || file[0] !== 88 || file[1] !== 78 || file[2] !== 66) throw new XnbError("Not a .xnb file");
  const flags = file[5];
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let data;
  if (flags & 128) data = inflateXnb(file, view.getUint32(10, true));
  else if (flags & 64) throw new XnbError("LZ4-compressed .xnb: not supported");
  else data = file.subarray(10);
  const r = new Reader(data);
  const readers = [];
  for (let i = r.varint(); i > 0; i--) {
    readers.push(r.string());
    r.i32();
  }
  r.varint();
  const index = r.varint();
  if (!readers[index - 1]?.startsWith("Microsoft.Xna.Framework.Content.Texture2DReader")) throw new XnbError("The .xnb does not contain a texture");
  const format = r.i32();
  if (format !== 0) throw new XnbError(`Unsupported texture format (${format})`);
  const width = r.i32();
  const height = r.i32();
  if (width <= 0 || height <= 0 || width > 16384 || height > 16384) throw new XnbError("Invalid texture dimensions");
  r.i32();
  const size = r.i32();
  if (size !== width * height * 4) throw new XnbError("Invalid texture pixel size");
  const rgba = Buffer.from(r.bytes(size));
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a === 0 || a === 255) continue;
    rgba[i] = Math.min(255, Math.round(rgba[i] * 255 / a));
    rgba[i + 1] = Math.min(255, Math.round(rgba[i + 1] * 255 / a));
    rgba[i + 2] = Math.min(255, Math.round(rgba[i + 2] * 255 / a));
  }
  return { width, height, rgba };
}
export {
  drawSprites,
  paintGroup,
  paintPixels,
  paints,
  readXnbTexture
};
