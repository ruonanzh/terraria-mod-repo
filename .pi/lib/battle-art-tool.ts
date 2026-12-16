// Local AOTA-style page assembly. Read from immutable inputs so swaps are lossless.
import { cut, inspectFrame } from "./battle-art.ts";
import { paste } from "./static-pose-tool.ts";
import { layout, type Sheet } from "./art-layout.ts";
import type { PngImage } from "./art-png.ts";
import { validCrop } from "./static-art.ts";
export function assemble(
  type: string,
  s: Sheet,
  ref: PngImage,
  source: PngImage | undefined,
  load: (path: string) => PngImage,
  palette?: string[],
  allowBaselineMotion = false,
) {
  const table = layout(type, s, ref.width, ref.height);
  const { cells, states } = table;
  const base = s.mapping ? ref : (source ?? ref);
  if (base.width !== ref.width || base.height !== ref.height)
    throw Error("SHEET_SIZE_MISMATCH");
  const image = { ...base, rgba: Buffer.from(base.rgba) };
  const changed = new Set<number>();
  if (s.mapping && !s.mapping.length) throw Error("EMPTY_MAPPING");
  for (const m of s.mapping ?? []) {
    const dest = cells[m.to];
    if (!Number.isSafeInteger(m.to) || !dest || changed.has(m.to))
      throw Error("DUPLICATE_OR_INVALID_TARGET: " + m.to);
    changed.add(m.to);
    const input = m.source !== undefined ? load(m.source) : (source ?? ref);
    const rect =
      m.crop ??
      (m.from !== undefined
        ? cells[m.from]
        : ([0, 0, input.width, input.height] as const));
    if (
      (m.from !== undefined &&
        (!Number.isSafeInteger(m.from) ||
          m.crop ||
          input.width !== ref.width ||
          input.height !== ref.height)) ||
      !rect
    )
      throw Error("INVALID_SOURCE_CELL");
    if (m.anchor && !validCrop([...m.anchor, 1, 1], [dest[2], dest[3]]))
      throw Error("ANCHOR_BOUNDS");
    paste(
      image,
      dest,
      cut(input, rect),
      m.offset,
      m.flip,
      m.offset !== undefined,
    );
  }
  const mask = Buffer.alloc(ref.width * ref.height);
  const issues: string[] = [],
    frames = cells.map((rect, i) => {
      const [x, y, w, h] = rect;
      for (let j = y; j < y + h; j++)
        mask.fill(1, j * ref.width + x, j * ref.width + x + w);
      const frame = cut(image, rect),
        original = cut(ref, rect);
      if (!frame.rgba.equals(original.rgba)) changed.add(i);
      return frame;
    });
  const checks = frames.map((frame, i) => {
    const check = inspectFrame(frame, palette),
      previous = inspectFrame(cut(ref, cells[i]));
    const baselineDelta =
      check.bounds && previous.bounds
        ? check.bounds[1] +
          check.bounds[3] -
          previous.bounds[1] -
          previous.bounds[3]
        : null;
    if (baselineDelta && !allowBaselineMotion)
      issues.push(
        "Changed lower edge in cell " + i + " by " + baselineDelta + " px",
      );
    if (check.paletteMismatches) issues.push("Palette mismatch in cell " + i);
    if (!check.bounds && previous.bounds) issues.push("Newly empty cell " + i);
    if (check.bounds && !previous.bounds)
      issues.push("Previously empty cell " + i);
    return {
      ...check,
      baselineDelta,
      anchor: s.mapping?.find((m) => m.to === i)?.anchor,
      cell: i,
      states: states.filter((st) => st.frames.includes(i)).map((st) => st.name),
    };
  });
  if (checks.every((check) => !check.bounds))
    issues.push("All sampled cells are empty");
  let gapChanges = 0;
  for (let i = 0; i < mask.length; i++)
    if (
      !mask[i] &&
      ref.rgba.readUInt32LE(i * 4) !== image.rgba.readUInt32LE(i * 4)
    )
      gapChanges++;
  if (gapChanges) issues.push("Changed pixels outside samples: " + gapChanges);
  return {
    image,
    frames,
    table,
    checks,
    issues,
    gapChanges,
    affected: states
      .filter((st) => st.frames.some((i) => changed.has(i)))
      .map((st) => st.name),
  };
}
