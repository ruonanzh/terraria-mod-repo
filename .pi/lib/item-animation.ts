import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { checkedPath, readChecked } from "./art-tool-files.ts";
import { encodePng, type PngImage } from "./art-png.ts";
import type { ArtParams } from "./static-art-tool.ts";
import { newImage, blitNearest, checkStatic } from "./static-art.ts";
import { assemble } from "./battle-art-tool.ts";
import { itemEffects } from "./item-effects.ts";

const presets = new Map([
  ["glow", [8, 2]],
  ["twinkle", [6, 1.5]],
  ["pulse", [6, 0.6]],
  ["shine", [8, 2]],
]);
export type ItemAnimation = {
  frames: number;
  duration: number;
  ticksPerFrame: number;
  frameWidth: number;
  frameHeight: number;
  gap: number;
  world: boolean;
  animation?: string;
};
export function validateAnimation(p: ArtParams) {
  const simple =
    p.type === "item_sheet" &&
    p.sheet === undefined &&
    ["animate", "assemble", "check"].includes(p.action);
  if (!simple) {
    if (
      p.action === "animate" ||
      [p.animation, p.duration, p.strength, p.world, p.sources].some(
        (x) => x !== undefined,
      ) ||
      typeof p.frames === "number"
    )
      throw Error(
        "INVALID_ANIMATION: Use item_sheet without an explicit sheet.",
      );
    return;
  }
  const animate = p.action === "animate",
    pack = p.action === "assemble";
  if (
    p.video !== undefined ||
    (animate ? !presets.has(p.animation!) : p.animation !== undefined) ||
    (p.strength !== undefined &&
      (!animate ||
        !Number.isFinite(p.strength) ||
        p.strength <= 0 ||
        p.strength > 1)) ||
    (p.world !== undefined && typeof p.world !== "boolean") ||
    (p.duration !== undefined &&
      (!Number.isFinite(p.duration) || p.duration <= 0)) ||
    (p.frames !== undefined &&
      (typeof p.frames !== "number" ||
        !Number.isInteger(p.frames) ||
        p.frames < 2 ||
        p.frames > 64)) ||
    (p.action === "check" ? !p.source : p.source !== undefined) ||
    (pack
      ? !Array.isArray(p.sources) ||
        p.sources.length < 2 ||
        p.sources.length > 64 ||
        p.sources.some((path) => typeof path !== "string" || !path) ||
        (p.frames !== undefined && p.frames !== p.sources.length)
      : p.sources !== undefined)
  )
    throw Error(
      "INVALID_ITEM_ANIMATION: For item_sheet use animate with a preset, assemble with 2-64 sources or check with a source sheet.",
    );
}

export function sheetDigest(png: Buffer) {
  return createHash("sha256").update(png).digest("hex");
}

// A project may contain several timings for identical pixels. Prefer the
// originating job, and do not guess between conflicting matches for a copy.
function restore(
  root: string,
  mod: string,
  path: string,
  image: PngImage,
): ItemAnimation | undefined {
  const dir = join(mod, ".preview");
  if (!checkedPath(root, dir, "directory")) return;
  const digest = sheetDigest(encodePng(image));
  const direct = path
    .replaceAll("\\", "/")
    .match(/\/\.preview\/(sheet-[\w-]+)\/sheet\.png$/)?.[1];
  const jobs = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && /^sheet-[\w-]+$/.test(e.name))
    .slice(-256)
    .map((e) => e.name);
  if (direct) jobs.unshift(direct);
  let match: ItemAnimation | undefined;
  for (const job of jobs) {
    try {
      const buf = readChecked(root, join(dir, job, "animation.json"), 2048);
      if (!buf) continue;
      const { sha256, animation: a } = JSON.parse(buf.toString());
      if (
        sha256 !== digest ||
        !Number.isInteger(a.frames) ||
        a.frames < 2 ||
        a.frames > 64 ||
        !Number.isInteger(a.ticksPerFrame) ||
        a.ticksPerFrame < 1 ||
        a.ticksPerFrame > 65535 ||
        typeof a.world !== "boolean" ||
        (a.animation !== undefined && !presets.has(a.animation))
      )
        continue;
      if (job === direct) return a;
      if (match && JSON.stringify(a) !== JSON.stringify(match)) return;
      match = a;
    } catch {
      /* Ignore unavailable or invalid optional receipts. */
    }
  }
  return match;
}

export function prepareAnimation(
  root: string,
  mod: string,
  p: ArtParams,
  ref: PngImage,
  source: PngImage | undefined,
  load: (path: string) => PngImage,
  palette?: string[],
) {
  validateAnimation(p);
  const saved = source ? restore(root, mod, p.source!, source) : undefined;
  const preset = presets.get(p.animation!);
  const count =
    typeof p.frames === "number"
      ? p.frames
      : (p.sources?.length ?? preset?.[0] ?? saved?.frames);
  const n = count ?? 0;
  const seconds =
    p.duration ??
    preset?.[1] ??
    (saved && saved.frames === n
      ? (saved.ticksPerFrame * n) / 60
      : p.sources
        ? 2
        : undefined);
  if (!n || !seconds)
    throw Error(
      "INVALID_ITEM_TIMING: Supply frames and duration in seconds for an uncached sheet.",
    );
  const ticks = Math.max(1, Math.round((seconds * 60) / n));
  if (ticks > 65535)
    throw Error("INVALID_ITEM_TIMING: Reduce duration to fit APNG timing.");
  const world = p.world ?? saved?.world ?? true;
  const effect =
    p.animation ?? (saved?.frames === n ? saved.animation : undefined);
  const first = source ?? (p.sources ? load(p.sources[0]) : ref);
  const gap = 2;
  function limit(w: number, h: number) {
    if (!Number.isInteger(h) || h < 1)
      throw Error(
        "INVALID_ITEM_SHEET: Include two transparent rows after every frame.",
      );
    if (w * (h + gap) * n > 2_000_000)
      throw Error(
        "INVALID_ITEM_SHEET: Reduce the sheet to at most 2000000 pixels.",
      );
  }
  limit(first.width, source ? first.height / n - gap : first.height);
  const generated = p.animation
    ? itemEffects(ref, p.animation, n, p.strength, p.block)
    : undefined;
  const frames = generated?.frames ?? p.sources?.map(load);
  const w = frames?.[0].width ?? first.width,
    h = frames?.[0].height ?? first.height / n - gap;
  limit(w, h);
  const step = h + gap;
  function stack(list: PngImage[]) {
    const page = newImage(w, step * n);
    list.forEach((frame, i) => {
      if (frame.width !== w || frame.height !== h)
        throw Error("INVALID_ITEM_FRAME: Use equal frame sizes.");
      blitNearest(page, frame, 0, i * step, 1);
    });
    return page;
  }
  const page = source ?? stack(frames!);
  const single = ref.width !== w || ref.height !== page.height;
  let base = ref;
  if (single && (ref.width !== w || ref.height !== h)) {
    const dx = (w - ref.width) / 2,
      dy = (h - ref.height) / 2;
    if (![dx, dy].every((v) => Number.isInteger(v) && v >= 0))
      throw Error(
        "INVALID_ITEM_REFERENCE: Use a centered single frame that fits the canvas, or match the full sheet including gaps.",
      );
    base = newImage(w, h);
    blitNearest(base, ref, dx, dy, 1);
  }
  const original = single ? stack(Array(n).fill(base)) : ref;
  // Gaps are never sampled. Ignore hidden RGB and check visible alpha even
  // where it matches the original sheet.
  const clean = { ...original, rgba: Buffer.from(original.rgba) };
  let visible = 0;
  for (let i = 0; i < n; i++) {
    const end = (i + 1) * step * w * 4,
      start = end - gap * w * 4;
    page.rgba.copy(clean.rgba, start, start, end);
    for (let j = start + 3; j < end; j += 4) if (page.rgba[j]) visible++;
  }
  const order = Array.from({ length: n }, (_, i) => i);
  const result = assemble(
    "item_sheet",
    {
      template: "custom",
      columns: 1,
      rows: n,
      step: [w, step],
      sample: [w, h],
      states: [
        { name: "inventory", frames: order, threshold: ticks },
        { name: "world", frames: world ? order : [0], threshold: ticks },
      ],
    },
    clean,
    page,
    load,
    palette,
    effect === "pulse",
  );
  result.gapChanges = visible;
  if (visible)
    result.issues.push("Visible pixels cropped by frame gaps: " + visible);
  result.issues.push(...(generated?.issues ?? []));
  const firstPixels = result.frames[0].rgba;
  const motion = result.frames.slice(1).some(({ rgba }) => {
    for (let i = 0; i < rgba.length; i += 4) {
      if (rgba[i + 3] !== firstPixels[i + 3]) return true;
      if (rgba[i + 3] && rgba.readUInt32LE(i) !== firstPixels.readUInt32LE(i))
        return true;
    }
    return false;
  });
  if (!motion)
    result.issues.push(
      "All frames match. Change visible pixels or try another effect.",
    );
  const animation: ItemAnimation = {
    animation: effect,
    frames: n,
    frameWidth: w,
    frameHeight: h,
    gap,
    world,
    ticksPerFrame: ticks,
    duration: (n * ticks) / 60,
  };
  const target = encodePng(single ? base : resultReference(ref, h));
  const grid = result.frames.map((f) =>
    checkStatic(target, encodePng(f), p.block),
  );
  grid.forEach((g, i) => {
    if (g.mixed || g.originMismatch)
      result.issues.push("Logical pixel grid mismatch in frame " + i);
  });
  return { result, original, animation, grid, single };
}

function resultReference(ref: PngImage, height: number) {
  return {
    width: ref.width,
    height,
    rgba: ref.rgba.subarray(0, ref.width * height * 4),
  };
}
