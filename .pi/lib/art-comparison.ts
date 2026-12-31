import { realpathSync } from "node:fs";
import { basename, extname, join, resolve, sep } from "node:path";
import { renderComparisonCard } from "../../tools/art-card/render.ts";
import { comparisonImage, frameRow, marginRange } from "./art-context.ts";
import { animationGrid } from "./art-wrap.ts";
import { itemCardScenes } from "./art-item-preview.ts";
import { layout, loopSeconds, type State } from "./art-layout.ts";
import { decodePng, encodeApng, type PngImage } from "./art-png.ts";
import type { ScenePair } from "./item-scenes.ts";
import {
  findBoundMod,
  portablePath,
  previewProject,
  publishArtOutput,
  readArtReference,
  readPreviewPng,
  type ArtToolContext,
} from "./art-tool-files.ts";
import { inspectFrame } from "./battle-art.ts";
import { comparisonCaption } from "./comparison-caption.ts";
import { guideScene, loadItemStage } from "./item-stage.ts";
import { vanillaKey, vanillaSheet } from "./replacement-layout.ts";
import { cropPixels, previewGrid } from "./static-art.ts";

export type ComparisonInput = {
  type: "item" | "animated_item" | "food" | "animation" | "on_ground";
  source: string;
  key?: string;
  frames?: number;
  frame?: number;
  duration?: number;
  actions?: Record<string, number[]>;
};

type Table = ReturnType<typeof layout> & { template?: string };

function animationPreview(
  action: State,
  duration: number | undefined,
  groups: PngImage[][],
  slot?: ScenePair,
) {
  const seconds = loopSeconds(action, duration) / action.frames.length;
  // APNG represents the delay as a pair of unsigned 16-bit integers.
  const hz = Math.round(1 / seconds);
  const denominator = Math.abs(seconds * hz - 1) < 1e-10 && hz <= 65535
    ? hz : Math.max(1, Math.min(60000, Math.floor(65535 / seconds)));
  const delay = [Math.max(1, Math.min(65535, Math.round(seconds * denominator))), denominator] as const;
  const strip = slot?.strip;
  const slots = strip && (groups.length === 2 ? [strip.original, strip.finished] : [strip.finished]).map(decodePng);
  const width = slots?.[0].width ?? groups[0][0].width;
  const height = slots ? slots[0].height / groups[0].length : groups[0][0].height;
  function draw(index: number) {
    const parts = groups.map((group, side) =>
      slots ? cropPixels(slots[side], [0, index * height, width, height]) : group[index],
    );
    return frameRow(parts, 600, 300, 8).canvas;
  }
  // Render one step at a time so long actions do not retain every enlarged frame.
  return encodeApng(action.frames.map(index => ({ get image() { return draw(index); }, delay })), true);
}

function customTable(
  input: ComparisonInput,
  { width, height }: PngImage,
): Table {
  if (input.type === "food") {
    const table = layout("item_sheet", { template: "food" }, width, height);
    const sample = height / 3 - 2;
    if (sample <= 0) throw Error("INVALID_PREVIEW");
    table.cells[0] = [0, 0, width, sample];
    return { ...table, template: "food" };
  }
  const animated = input.type === "animation" || input.type === "animated_item";
  const count = input.frames ?? (animated ? 0 : 1);
  const stride = height / count;
  const sample = stride - (input.type === "animated_item" ? 2 : 0);
  if (
    !Number.isSafeInteger(count) ||
    count < 1 ||
    !Number.isSafeInteger(stride) ||
    sample < 1
  )
    throw Error("INVALID_PREVIEW");
  return layout(
    "static",
    { columns: 1, rows: count, step: [width, stride], sample: [width, sample] },
    width,
    height,
  );
}

// One pose, using the visible frame rectangle rather than the row stride.
async function groundPreview(
  root: string,
  ctx: ArtToolContext,
  source: PngImage,
  table: Table,
  original: PngImage | undefined,
  frame = 0,
  signal?: AbortSignal,
) {
  if (!Number.isSafeInteger(frame) || !table.cells[frame])
    throw Error("INVALID_PREVIEW");
  const pose = cropPixels(source, table.cells[frame]);
  const { width, height } = pose;
  const frames = table.cells.length;
  const info = [
    `Frame index: ${frame}`,
    `Frame count: ${frames}`,
    `Frame size: ${width} × ${height} px`,
  ];
  const result = { ok: true, width, height, frames, frame, groundInfo: info };
  const bounds = inspectFrame(pose).bounds;
  if (!bounds) {
    info.push("NOTE: The selected frame has no visible pixels.");
    return result;
  }
  const [x, y, visibleWidth, visibleHeight] = bounds;
  const bottomMargin = height - y - visibleHeight;
  const stage = await loadItemStage(
    root,
    () => findBoundMod(ctx, root, {}),
    signal,
    "guide",
  );
  const scene = stage?.guide
    ? guideScene(stage, cropPixels(pose, [x, y, visibleWidth, visibleHeight]))
    : undefined;
  const { image, zoom } = comparisonImage([[scene ?? pose]]);
  info.push(
    `Visible size: ${visibleWidth} × ${visibleHeight} px`,
    `Bottom transparent margin: ${bottomMargin} px`,
    "",
  );
  if (scene)
    info.push(
      `Ground comparison at ${zoom} zoom.`,
      "Left: the vanilla Guide NPC.",
      "Right: the selected frame without mirroring.",
      "Both sprites are aligned to the ground for comparison.",
      "This preview does not apply your mod's drawing code.",
    );
  else
    info.push(
      "NOTE: The Guide comparison is unavailable.",
      `Showing the selected frame at ${zoom}.`,
    );
  return {
    ...result,
    ...previewGrid(pose, original && cropPixels(original, table.cells[frame])),
    visibleWidth,
    visibleHeight,
    bottomMargin,
    imagePreview: image,
  };
}

export async function previewComparison(
  input: ComparisonInput,
  ctx: ArtToolContext,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const root = realpathSync.native(ctx.cwd);
  const { source } = input;
  const path = source.startsWith(resolve(ctx.cwd) + sep)
    ? portablePath(resolve(ctx.cwd), source)
    : source.replaceAll("\\", "/");
  const ground = input.type === "on_ground";
  const project = ground ? undefined : previewProject(ctx, root);
  const bytes = ground
    ? readPreviewPng(ctx, source).bytes
    : readArtReference(root, project, path);
  const image = decodePng(bytes);
  const { width, height } = image;
  const key = vanillaKey(path, input.key);
  const original = key
    ? await vanillaSheet(root, key, signal).catch((error) => {
        signal?.throwIfAborted();
        if (input.key || error.message !== "INPUT_NOT_FOUND") throw error;
        return undefined;
      })
    : undefined;
  if (
    original &&
    (width !== original.image.width || height !== original.image.height)
  )
    throw Error("SHEET_SIZE_MISMATCH");
  const table = original?.table ?? customTable(input, image);
  if (input.type === "on_ground")
    return groundPreview(root, ctx, image, table, original?.image, input.frame, signal);

  const { cells } = table;
  const type =
    table.template === "food"
      ? "food"
      : input.type === "item" && cells.length > 1
        ? "animated_item"
        : input.type;
  const actions = Object.entries(input.actions ?? {}).map(([name, frames]) => ({
    name,
    frames,
  }));
  if (
    actions.some(
      (a) =>
        !Array.isArray(a.frames) ||
        !a.frames.length ||
        a.frames.some((i) => !Number.isSafeInteger(i) || !cells[i]),
    ) ||
    (input.duration !== undefined &&
      (!Number.isFinite(input.duration) || input.duration <= 0))
  )
    throw Error("INVALID_PREVIEW");
  const states = actions.length ? actions : table.states;
  const scenes =
    type === "animation"
      ? undefined
      : await itemCardScenes(
          root,
          project,
          { type: "item_sheet" },
          original?.image ?? image,
          image,
          signal,
          { ...table, sceneStrip: !!project && type === "animated_item" },
        );
  const sample = (sheet: PngImage) =>
    cells.map((cell) => cropPixels(sheet, cell));
  const finished = sample(image);
  const parts =
    type === "item" && scenes
      ? [scenes.slot, scenes.world]
      : type === "food" && scenes?.right && scenes.plate
        ? [scenes.slot, scenes.right, scenes.plate]
        : undefined;
  const groups = [parts ? parts.map((p) => decodePng(p.finished)) : finished];
  if (original)
    groups.unshift(
      parts ? parts.map((p) => decodePng(p.original)) : sample(original.image),
    );
  const animation = type === "animation" ? animationGrid(groups) : undefined;
  const grid = animation ?? comparisonImage(groups);
  const bottomMargin =
    type === "animation" || type === "animated_item"
      ? marginRange(finished)
      : undefined;
  const [, , frameWidth, frameHeight] = cells[0];
  const caption = comparisonCaption({
    type,
    key: original ? key : undefined,
    width,
    height,
    zoom: grid.zoom,
    frames: cells.length,
    frameWidth,
    frameHeight,
    wrapped: grid.wrapped,
    rows: animation?.wrapped ? animation : undefined,
    scenes: !!parts,
    original: !!original,
    bottomMargin,
    actions: input.actions,
    strideY: table.step[1],
  });
  const artPreview = [{ image: grid.image, caption }];
  const review = previewGrid(image, original?.image, cells);
  if (!project) return { ok: true, artPreview, ...review };
  const name = basename(path, extname(path));
  const html = renderComparisonCard({
    type,
    name,
    key: original ? key : undefined,
    original: original?.bytes,
    finished: bytes,
    cells,
    states,
    scenes,
    duration: input.duration,
  });
  signal?.throwIfAborted();
  const card = publishArtOutput(
    root,
    join(project, ".preview", name + ".modpage.html"),
    Buffer.from(html),
  );
  const action = (type === "animation" || type === "animated_item") && cells.length > 1
    ? states.find(s => s.frames.length > 1) : undefined;
  const preview = action && publishArtOutput(
    root,
    resolve(root, card.replace(/\.modpage\.html$/, ".preview.apng")),
    animationPreview(action, input.duration, groups, scenes?.slot),
  );
  return {
    ok: true,
    path,
    card,
    animationPreview: preview,
    width,
    height,
    frameWidth,
    frameHeight,
    frameCount: cells.length,
    bottomMargin,
    artPreview,
    ...review,
  };
}
