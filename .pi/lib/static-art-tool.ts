import { realpathSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { writeGpl } from "./art-gpl.ts";
import { artCanvas } from "./art-generation.ts";
import { renderArtCard } from "../../tools/art-card/render.mjs";
import { MAX_IMAGE_PIXELS, decodePng, readPngSize } from "./art-png.ts";
import {
  findBoundMod,
  getPalette,
  jobPath,
  modFile,
  portablePath,
  publish,
  readArtReference,
  readRequired,
  reserveJob,
  type ArtToolContext,
} from "./art-tool-files.ts";
import {
  measureGrid,
  processStatic,
  recolorStatic,
  checkStatic,
  padComparison,
  referenceGeometry,
  type StaticGeometry,
  type ArtCrop,
} from "./static-art.ts";

export type ArtParams = {
  action: string;
  type: string;
  modDir: string;
  reference: string;
  name?: string;
  source?: string;
  mask?: string;
  palette?: string | string[];
  prompt?: string;
  playerRef?: string;
  block?: number;
  crop?: ArtCrop;
  geometry?: StaticGeometry;
  recolor?: Record<string, string>;
  mode?: "map" | "hue" | "gradient";
  map?: Record<string, string>;
  targetColor?: string;
  gradient?: string[];
  chromaKey?: string;
  [key: string]: unknown;
};
const colorFields = ["mode", "map", "targetColor", "gradient"];
const recolorFields = new Set([
  "action",
  "type",
  "modDir",
  "reference",
  "name",
  "block",
  "mask",
  ...colorFields,
]);
export function hasRecolorInput(p: ArtParams) {
  return (
    p.action === "recolor" || colorFields.some((key) => p[key] !== undefined)
  );
}

export async function runStaticArtTool(
  p: ArtParams,
  ctx: ArtToolContext,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  if (
    hasRecolorInput(p) &&
    (p.action !== "recolor" ||
      Object.keys(p).some(
        (key) => p[key] !== undefined && !recolorFields.has(key),
      ) ||
      (p.mask !== undefined && (typeof p.mask !== "string" || !p.mask.trim())))
  )
    throw Error(
      "INVALID_RECOLOR_OPTIONS: Use action=recolor with a reference and one mode. Omit processing, sheet and generation options. Supply a PNG path or omit mask.",
    );
  const workspace = realpathSync.native(ctx.cwd);
  const mod = findBoundMod(ctx, workspace, p);
  const reference = readArtReference(workspace, mod, p.reference);
  const grid = measureGrid(reference, p.block);

  if (p.action === "refs") {
    const { rgba } = decodePng(reference);
    const colors = new Set<string>();
    for (let i = 0; i < rgba.length && colors.size <= 256; i += 4)
      if (rgba[i + 3]) colors.add("#" + rgba.toString("hex", i, i + 3));
    let geometry;
    try {
      if (!grid.uncertain)
        geometry = referenceGeometry(
          [grid.width, grid.height],
          artCanvas(grid.width, grid.height, p.canvas),
        );
    } catch (error) {
      if (p.canvas !== undefined) throw error;
    }
    return {
      ok: true,
      grid,
      geometry,
      palette: colors.size <= 256 ? [...colors] : undefined,
      reference: p.reference,
      review: !grid.visible
        ? "Empty image"
        : grid.uncertain
          ? "Verify the native grid or measure each sampled rectangle."
          : undefined,
    };
  }
  if (!["check", "process", "recolor"].includes(p.action))
    throw Error("INVALID_ACTION");
  if (p.action === "check" && !p.source) throw Error("SOURCE_REQUIRED");
  const raw = p.source ? readArtReference(workspace, mod, p.source) : reference;
  const palette =
    p.action === "recolor" ? undefined : getPalette(workspace, mod, p.palette);
  const mask = p.mask
    ? readRequired(workspace, modFile(workspace, mod, p.mask, ".png"))
    : undefined;
  const result =
    p.action === "process"
      ? await processStatic(reference, raw, { ...p, palette, mask }, signal)
      : undefined;
  const png =
    p.action === "recolor"
      ? recolorStatic(
          reference,
          {
            mode: p.mode,
            map: p.map,
            targetColor: p.targetColor,
            gradient: p.gradient,
            mask,
          },
          signal,
        )
      : (result?.png ?? raw);
  const check = checkStatic(reference, png, p.block);
  const [width, height] = check.actual;
  const pixels = (width + grid.width + 2) * Math.max(height, grid.height);
  const zoom = Math.min(4, Math.floor(Math.sqrt(MAX_IMAGE_PIXELS / pixels)));
  if (!zoom) throw Error("COMPARISON_TOO_LARGE");
  const comparison = padComparison(reference, png);
  const preview = padComparison(reference, png, zoom);
  signal?.throwIfAborted();
  const job = jobPath(workspace, mod, "art-", p.name ?? randomUUID());
  if (!reserveJob(workspace, job)) throw Error("OUTPUT_CONFLICT");
  const save = (name: string, data: Buffer) => {
    const file = join(job, name);
    publish(workspace, file, data);
    return portablePath(workspace, file);
  };
  const card = save(
    "design-card.modpage.html",
    Buffer.from(renderArtCard(p.name ?? "Terraria art", reference, png, zoom)),
  );
  return {
    ok: check.dimensions,
    card,
    warning: grid.uncertain
      ? "Verify the original grid before scaling. Use block=1 only after confirming native pixels."
      : !check.styleOk
        ? "Review visible blocks and alpha."
        : undefined,
    check,
    scale: result?.scale,
    crop: result?.crop,
    sourceSize: readPngSize(raw),
    reference: save("original.png", reference),
    source: p.source ?? p.reference,
    path: save("result.png", png),
    comparison: save("comparison.png", comparison),
    preview: save("preview.png", preview),
    zoom,
    palettePath: palette && save("colors.gpl", Buffer.from(writeGpl(palette))),
  };
}
