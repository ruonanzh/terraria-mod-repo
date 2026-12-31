import { realpathSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { writeGpl } from "./art-gpl.ts";
import { renderArtCard } from "../../tools/art-card/render.ts";
import { itemCardScenes, validateItemPreview } from "./art-item-preview.ts";
import type { ItemPreview } from "./item-scenes.ts";
import {
  MAX_IMAGE_PIXELS,
  decodePng,
  encodePng,
  readPngSize,
} from "./art-png.ts";
import { cut } from "./battle-art.ts";
import {
  artOutput,
  findBoundMod,
  getPalette,
  jobPath,
  modFile,
  portablePath,
  publish,
  publishArtOutput,
  publishArtwork,
  readArtReference,
  readRequired,
  reserveJob,
  type ArtToolContext,
} from "./art-tool-files.ts";
import {
  measureGrid,
  fitReference,
  processStatic,
  recolorStatic,
  checkStatic,
  padComparison,
  type StaticGeometry,
  type ArtCrop,
} from "./static-art.ts";

export type ArtParams = {
  action: string;
  type: string;
  modDir: string;
  reference: string;
  name?: string;
  out?: string;
  size?: number[];
  source?: string;
  sources?: string[];
  frames?: number | number[];
  duration?: number;
  animation?: "glow" | "twinkle" | "pulse" | "shine";
  strength?: number;
  world?: boolean;
  mask?: string;
  palette?: string | string[];
  block?: number;
  crop?: ArtCrop;
  geometry?: StaticGeometry;
  recolor?: Record<string, string>;
  itemPreview?: ItemPreview;
  delivery?: "png" | "item";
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
  "out",
  "crop",
  "block",
  "mask",
  "itemPreview",
  "delivery",
  ...colorFields,
]);
function hasRecolorInput(p: ArtParams) {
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
      "INVALID_RECOLOR_OPTIONS: Use action=recolor with a reference and one mode. Use only recolor options. Supply a PNG path or omit mask.",
    );
  const workspace = realpathSync.native(ctx.cwd);
  const mod = findBoundMod(ctx, workspace, p);
  const out = artOutput(workspace, mod, p);
  const input = readArtReference(workspace, mod, p.reference);
  const original = p.action === "process" && p.source ? fitReference(input, p.size) : input;
  const crop =
    !p.source && (p.action === "process" || p.action === "recolor")
      ? p.crop
      : undefined;
  const reference = crop ? encodePng(cut(decodePng(original), crop)) : original;
  if (p.itemPreview !== undefined) {
    const { width, height } = readPngSize(reference);
    validateItemPreview(p, width, height);
  }
  if (p.action === "refs") {
    const grid = measureGrid(reference, p.block);

    const { rgba } = decodePng(reference);
    const colors = new Set<string>();
    for (let i = 0; i < rgba.length && colors.size <= 256; i += 4)
      if (rgba[i + 3]) colors.add("#" + rgba.toString("hex", i, i + 3));
    return {
      ok: true,
      grid,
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
  let mask = p.mask
    ? readRequired(workspace, modFile(workspace, mod, p.mask, ".png"))
    : undefined;
  if (crop && mask) {
    const size = readPngSize(original);
    const image = decodePng(mask);
    if (image.width !== size.width || image.height !== size.height)
      throw Error("INVALID_MASK");
    mask = encodePng(cut(image, crop));
  }
  return finishStaticArt(
    workspace,
    mod,
    p,
    reference,
    raw,
    palette,
    mask,
    signal,
    out,
  );
}

async function finishStaticArt(
  workspace: string,
  mod: string,
  p: ArtParams,
  reference: Buffer,
  raw: Buffer,
  palette: string[] | undefined,
  mask: Buffer | undefined,
  signal?: AbortSignal,
  out?: string,
) {
  const grid = measureGrid(reference, p.block);
  // A reference crop is already at native size. Only a separate source needs fitting.
  const cropped = !p.source && p.crop;
  const fit = cropped ? { ...p, crop: undefined, geometry: undefined } : p;
  const result =
    p.action === "process" &&
    (!cropped || palette || mask || p.chromaKey || p.recolor)
      ? await processStatic(reference, raw, { ...fit, palette, mask }, signal)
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
  if (p.delivery) {
    const scenes =
      p.delivery === "item"
        ? await itemCardScenes(
            workspace,
            mod,
            { ...p, itemPreview: {} },
            reference,
            png,
            signal,
          )
        : undefined;
    signal?.throwIfAborted();
    const html =
      p.delivery === "item"
        ? renderArtCard(
            p.name ?? "Terraria art",
            reference,
            png,
            4,
            undefined,
            scenes,
          )
        : undefined;
    return {
      ok: check.dimensions,
      check,
      warning: !check.styleOk
        ? "Check the visible pixel blocks. Check the transparency of the pixels."
        : undefined,
      ...publishArtwork(workspace, mod, out, png, html),
    };
  }
  const [width, height] = check.actual;
  const pixels = (width + grid.width + 2) * Math.max(height, grid.height);
  const zoom = Math.min(4, Math.floor(Math.sqrt(MAX_IMAGE_PIXELS / pixels)));
  if (!zoom) throw Error("COMPARISON_TOO_LARGE");
  const includeCard = p.type !== "static" || p.itemPreview !== undefined;
  const preview = padComparison(reference, png, zoom);
  const scenes =
    includeCard && check.dimensions
      ? await itemCardScenes(workspace, mod, p, reference, png, signal)
      : undefined;
  signal?.throwIfAborted();
  const job = jobPath(workspace, mod, "art-", p.name ?? randomUUID());
  if (!reserveJob(workspace, job)) throw Error("OUTPUT_CONFLICT");
  const save = (name: string, data: Buffer) => {
    const file = join(job, name);
    publish(workspace, file, data);
    return portablePath(workspace, file);
  };
  const review = includeCard
    ? {
        card: save(
          "design-card.modpage.html",
          Buffer.from(
            renderArtCard(
              p.name ?? "Terraria art",
              reference,
              png,
              zoom,
              undefined,
              scenes,
            ),
          ),
        ),
        comparison: save("comparison.png", padComparison(reference, png)),
      }
    : {};
  return {
    ok: check.dimensions,
    ...review,
    warning: grid.uncertain
      ? "Verify the original grid before scaling. Use block=1 only after confirming native pixels."
      : !check.styleOk
        ? "Check the visible pixel blocks. Check the transparency of the pixels."
        : undefined,
    check,
    scale: result?.scale,
    crop: cropped || result?.crop,
    sourceSize: readPngSize(raw),
    reference: save("original.png", reference),
    source: p.source ?? p.reference,
    preview: save("preview.png", preview),
    zoom,
    palettePath: palette && save("colors.gpl", Buffer.from(writeGpl(palette))),
    path:
      out && check.dimensions
        ? publishArtOutput(workspace, out, png)
        : save("result.png", png),
  };
}
