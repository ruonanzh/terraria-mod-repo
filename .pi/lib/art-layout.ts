import type { ArtCrop, ArtSize } from "./static-art.ts";
import { validCrop } from "./static-art.ts";
export type State = {
  name: string;
  frames: number[];
  fps?: number;
  counterStep?: number;
  threshold?: number;
};

// Use the same clock for the Art Card and the standalone animation.
export function loopSeconds(action: State, duration?: number) {
  const { frames, threshold, counterStep = 1, fps } = action;
  const rate = threshold ? 60 / Math.ceil(threshold / counterStep) : fps;
  return rate ? frames.length / rate : (duration ?? frames.length / 10);
}
type Piece = {
  source?: string;
  crop?: ArtCrop;
  offset?: ArtSize;
  flip?: boolean;
};
export type Sheet = {
  template?: string;
  columns?: number;
  rows?: number;
  step?: ArtSize;
  sample?: ArtSize;
  rowHeights?: number[];
  region?: ArtCrop;
  states?: State[];
  mapping?: (Piece & { to: number; from?: number; anchor?: ArtSize })[];
  layers?: (Piece & { frame?: number; tint?: string })[];
};
const range = (length: number, start = 0) =>
  Array.from({ length }, (_, i) => i + start);
const state = (name: string, frames: number[], fps?: number) => ({
  name,
  frames,
  fps,
});
// Frame numbers are zero-based.
export function layout(type: string, s: Sheet, w: number, h: number) {
  const template = s.template ?? "custom";
  let columns = 1,
    rows = 0,
    step: ArtSize = [w, h],
    sample: ArtSize | undefined,
    states: State[] = [],
    expected = "",
    trim = false;
  const explicit = ["custom", "tile", "furniture"].includes(template);
  if (
    !explicit &&
    ([s.columns, s.rows, s.step].some((v) => v !== undefined) ||
      (template !== "hair" && s.sample !== undefined))
  )
    throw Error("PRESET_LAYOUT: Use custom for other geometry");
  if (s.region) {
    if (!explicit || !validCrop(s.region, [w, h]))
      throw Error("INVALID_REGION");
    w = s.region[2];
    h = s.region[3];
  }
  switch (template) {
    case "star": {
      expected = "item_sheet";
      rows = 8;
      step = [22, 26];
      sample = [22, 24];
      const ping = [...range(8), ...range(6, 1).reverse()];
      states = [
        { ...state("inventory", ping), threshold: 5 },
        { ...state("world", [...ping, 0]), threshold: 5 },
      ];
      break;
    }
    case "food":
      expected = "item_sheet";
      rows = 3;
      step = [w, h / 3];
      states = ["inventory", "held", "plate"].map((name, i) =>
        state(name, [i]),
      );
      break;
    case "slime":
      expected = "npc";
      rows = 2;
      step = [32, 26];
      states = ["idle", "moving", "special"].map((name, i) => ({
        ...state(name, [0, 1]),
        counterStep: i + 1,
        threshold: 8,
      }));
      break;
    case "bunny":
      expected = "projectile";
      rows = 8;
      step = [48, 40];
      states = [
        state("idle", [0]),
        state("run", range(7), 10),
        state("rise", [4]),
        state("fall", [6]),
        state("follow", [7]),
      ];
      break;
    case "guide":
      expected = "town_npc";
      rows = 26;
      step = [40, 56];
      states = [
        state("standing", [0]),
        state("air", [1]),
        state("walk", range(14, 2), 10),
        state("interaction samples", range(5, 16)),
        state("direction samples", range(5, 21)),
      ];
      break;
    case "cat":
      expected = "town_npc";
      rows = 28;
      step = [44, 40];
      break;
    case "hair":
      if (![40, 42].includes(w)) throw Error("HAIR_WIDTH");
      expected = "hair";
      rows = 14;
      step = [w, 56];
      if (
        s.sample !== undefined &&
        (!Array.isArray(s.sample) ||
          s.sample.length !== 2 ||
          s.sample[0] !== w ||
          ![54, 56].includes(s.sample[1]))
      )
        throw Error("INVALID_SAMPLE");
      sample = s.sample ?? [w, 54];
      states = [
        state(
          "body frames",
          range(20).map((i) => Math.max(0, i - 6)),
        ),
      ];
      break;
    case "skin_coat":
    case "coat":
      expected = template === "skin_coat" ? "player_skin" : "equipment";
      columns = 9;
      rows = 4;
      step = [40, 56];
      states = [
        "male torso",
        "male shoulders",
        "female torso",
        "female shoulders",
      ].map((name, i) => state(name, [9 * i, 9 * i + 1]));
      for (const [name, start] of [
        ["front", 0],
        ["back", 18],
      ] as const) {
        states.push(
          state(
            name + " arm by body frame",
            [
              2, 3, 4, 5, 6, 11, 12, 13, 13, 13, 13, 12, 12, 12, 14, 15, 15, 14,
              12, 12,
            ].map((n) => start + n),
          ),
          state(
            name + " stretch",
            range(4).map((i) => 9 * i + (start ? 8 : 7)),
          ),
        );
      }
      break;
    case "head":
    case "legs":
    case "skin":
      // Armor_Head_1 and Armor_Legs_1 are 40x1120. Player_0_0 ends two rows earlier.
      if (w !== 40 || ![1118, 1120].includes(h))
        throw Error("UNKNOWN_PLAYER_LAYOUT: Supply a custom layout");
      expected = template === "skin" ? "player_skin" : "equipment";
      rows = 20;
      step = [40, 56];
      trim = h === 1118;
      states = [
        state(template === "legs" ? "legFrame" : "bodyFrame", range(20)),
      ];
      break;
    case "custom":
    case "tile":
    case "furniture":
      expected = template === "custom" ? type : "static";
      columns = s.columns!;
      rows = s.rows!;
      step = s.step ?? [w / columns, h / rows];
      sample = s.sample;
      break;
    default:
      throw Error("UNKNOWN_TEMPLATE");
  }
  if (type !== expected) throw Error("TEMPLATE_TYPE_MISMATCH");
  if (
    !step ||
    step.length !== 2 ||
    (sample && sample.length !== 2) ||
    ![columns, rows, ...step, ...(sample ?? [])].every(
      (n) => Number.isSafeInteger(n) && n > 0,
    ) ||
    columns * rows > 1024
  )
    throw Error("INVALID_LAYOUT");
  const [dx, dy] = step,
    [sw, sh] = sample ?? step;
  const heights = s.rowHeights ?? range(rows).map(() => sh);
  if (
    (s.rowHeights && template !== "furniture") ||
    heights.length !== rows ||
    heights.some((n) => !Number.isSafeInteger(n) || n < 1) ||
    sw > dx ||
    sh > dy
  )
    throw Error("INVALID_SAMPLE");
  let y = 0;
  const cells: ArtCrop[] = [];
  for (let j = 0; j < rows; j++) {
    const height = heights[j] - (trim && j === rows - 1 ? 2 : 0);
    for (let i = 0; i < columns; i++) {
      const rect: ArtCrop = [i * dx, y, sw, height];
      if (!validCrop(rect, [w, h]))
        throw Error("SAMPLE_OUT_OF_BOUNDS: cell " + cells.length);
      cells.push([
        rect[0] + (s.region?.[0] ?? 0),
        rect[1] + (s.region?.[1] ?? 0),
        sw,
        height,
      ]);
    }
    y += height + dy - sh;
  }
  if (
    (!explicit && (w !== columns * dx || h !== y)) ||
    ![columns * dx, (columns - 1) * dx + sw].includes(w) ||
    ![y, y - dy + sh].includes(h)
  )
    throw Error("SHEET_SIZE_MISMATCH");
  states =
    s.states ??
    (states.length ? states : [state("samples", range(cells.length))]);
  if (
    !states.length ||
    states.length > 64 ||
    states.reduce((total, s) => total + s.frames.length, 0) > 2048
  )
    throw Error("INVALID_STATES");
  for (const st of states)
    if (
      !st.name ||
      !st.frames.length ||
      st.frames.some((i) => !Number.isSafeInteger(i) || !cells[i]) ||
      (st.fps !== undefined &&
        (!Number.isInteger(st.fps) || st.fps < 1 || st.fps > 240))
    )
      throw Error("INVALID_STATE_FRAME");
  return { cells, states, step, columns, rows };
}
