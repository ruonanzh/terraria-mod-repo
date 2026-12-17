import { prepareAnimation, sheetDigest } from "./item-animation.ts";
import { renderArtCard } from "../../tools/art-card/render.mjs";
import { itemCardScenes, validateItemPreview } from "./art-item-preview.ts";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import {
  type ArtToolContext,
  artOutput,
  publishArtOutput,
  publishArtwork,
  findBoundMod,
  getPalette,
  readArtReference,
  jobPath,
  reserveJob,
  portablePath,
  publish,
} from "./art-tool-files.ts";
import type { ArtParams } from "./static-art-tool.ts";
import {
  decodePng,
  encodePng,
  encodeApng,
  readPngSize,
  MAX_IMAGE_PIXELS,
  type PngImage,
} from "./art-png.ts";
import { newImage, blitNearest, checkStatic } from "./static-art.ts";
import { assemble } from "./battle-art-tool.ts";
import { cut } from "./battle-art.ts";
import type { Sheet } from "./art-layout.ts";
import { overlay } from "./art-wear.ts";
import { compareDesign } from "./concept-art-tool.ts";
export async function runArtSheet(
  p: ArtParams,
  ctx: ArtToolContext,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  signal?.throwIfAborted();
  const root = realpathSync.native(ctx.cwd),
    mod = findBoundMod(ctx, root, p);
  const sheet = p.sheet as Sheet;
  const out = artOutput(root, mod, p);
  const simple =
    p.type === "item_sheet" &&
    sheet === undefined &&
    ["animate", "assemble", "check"].includes(p.action);
  if (!simple && (!sheet || !["assemble", "check", "refs"].includes(p.action)))
    throw Error("SHEET_REQUIRED: Use refs, assemble or check with sheet");
  if (p.action === "check" && (!p.source || sheet?.mapping))
    throw Error("CHECK_REQUIRES_COMPLETE_SOURCE");
  if ((sheet?.layers?.length ?? 0) > 32) throw Error("TOO_MANY_LAYERS");
  const cache = new Map<string, PngImage>();
  let budget = MAX_IMAGE_PIXELS;
  const load = (path: string) => {
    const previous = cache.get(path);
    if (previous) return previous;
    const buf = readArtReference(root, mod, path);
    const { width, height } = readPngSize(buf);
    if ((budget -= width * height) < 0) throw Error("INPUT_TOO_LARGE");
    const image = decodePng(buf);
    cache.set(path, image);
    return image;
  };
  const input = load(p.reference);
  const ref = p.action === "animate" && p.crop ? cut(input, p.crop) : input;
  const source = p.source !== undefined ? load(p.source) : undefined;
  const prepared = simple
    ? prepareAnimation(
        root,
        mod,
        p,
        ref,
        source,
        load,
        getPalette(root, mod, p.palette),
      )
    : undefined;
  const animation = prepared?.animation;
  const { image, frames, table, checks, issues, gapChanges, affected } =
    prepared?.result ??
    assemble(
      p.type,
      sheet,
      ref,
      source,
      load,
      getPalette(root, mod, p.palette),
    );
  const original = encodePng(prepared?.original ?? ref),
    png = encodePng(image);
  const grid = prepared?.grid ?? checkStatic(original, png, p.block);
  if (!Array.isArray(grid) && grid.mixed)
    issues.push("Mixed logical pixels: " + grid.mixed);
  if (p.delivery && animation) {
    let html: string | undefined;
    if (p.delivery === "item") {
      const scenes = await itemCardScenes(root, mod, p, ref, image, signal, {
        ...table,
        staticOriginal: prepared?.single,
      });
      const loop = encodeApng(
        frames.map((frame) => ({
          image: frame,
          delay: [animation.ticksPerFrame, 60] as const,
        })),
        true,
      );
      html = renderArtCard(
        p.name ?? "Terraria art",
        encodePng(ref),
        png,
        4,
        {
          animation,
          views: [
            {
              name: "inventory",
              strip: png,
              loop,
              timing:
                animation.ticksPerFrame + " ticks per frame at 60 ticks/s",
            },
          ],
        },
        scenes,
      );
    }
    signal?.throwIfAborted();
    const { path, card } = publishArtwork(root, mod, out, png, html);
    return {
      ok: !gapChanges,
      output: path,
      ...(card ? { card } : {}),
      animation,
      issues,
      review: issues.length > 0,
    };
  }
  const design = compareDesign(original, png);
  const job = jobPath(root, mod, "sheet-", p.name ?? randomUUID());
  const files = new Map<string, Buffer>();
  const add = (file: string, data: Buffer) => {
    const path = join(job, file);
    files.set(path, data);
    return portablePath(root, path);
  };
  const comparison = add("comparison.png", design.large),
    native = add("native.png", design.native);
  if (animation)
    add(
      "animation.json",
      Buffer.from(JSON.stringify({ sha256: sheetDigest(png), animation })),
    );
  const views: {
    name: string;
    strip: Buffer;
    loop?: Buffer;
    timing?: string;
  }[] = [];
  let pixels = 0;
  const states = table.states.map((st, index) => {
    const sequence = st.frames.map((i) => frames[i]);
    const w = Math.max(...sequence.map((f) => f.width)),
      h = Math.max(...sequence.map((f) => f.height));
    if ((pixels += w * h * sequence.length) > MAX_IMAGE_PIXELS)
      throw Error("STATE_PREVIEW_TOO_LARGE");
    const cols = Math.min(sequence.length, 16);
    const page = newImage(w * cols, h * Math.ceil(sequence.length / cols));
    sequence.forEach((f, i) =>
      blitNearest(page, f, (i % cols) * w, Math.floor(i / cols) * h, 1),
    );
    const stripBytes = encodePng(page);
    const strip = add("state-" + index + ".png", stripBytes);
    const ticks = st.threshold
      ? Math.ceil(st.threshold / (st.counterStep ?? 1))
      : 1;
    const rate = st.threshold ? 60 : st.fps;
    const timing = animation
      ? ticks + " ticks per frame at 60 ticks/s"
      : rate
        ? st.threshold
          ? "Illustrative: " + ticks + " updates per frame at 60 updates/s"
          : "Illustrative: " + rate + " fps"
        : undefined;
    const loop =
      rate && sequence.length > 1
        ? encodeApng(
            sequence.map((frame) => {
              const image = newImage(w, h);
              blitNearest(image, frame, 0, 0, 1);
              return { image, delay: [ticks, rate] as const };
            }),
            true,
          )
        : undefined;
    const animated = loop ? add("loop-" + index + ".png", loop) : undefined;
    views.push({ name: st.name, strip: stripBytes, loop, timing });
    return { ...st, strip, animated, timing };
  });
  const tryOn = sheet?.layers?.length
    ? encodePng(overlay(table.step, sheet.layers, frames, load))
    : undefined;
  const [, , frameWidth, frameHeight] = table.cells[0];
  validateItemPreview(p, frameWidth, frameHeight, table);
  const scenes = await itemCardScenes(root, mod, p, ref, image, signal, {
    ...table,
    template: sheet?.template,
    staticOriginal: prepared?.single,
  });
  const card = add(
    "design-card.modpage.html",
    Buffer.from(
      renderArtCard(
        p.name ?? "Terraria art",
        prepared ? encodePng(ref) : original,
        png,
        design.scale,
        {
          views,
          animation,
          tryOn,
        },
        scenes,
      ),
    ),
  );
  const wear = tryOn ? add("overlay.png", tryOn) : undefined;
  const report = add(
    "report.json",
    Buffer.from(
      JSON.stringify(
        {
          params: p,
          animation,
          table: prepared
            ? { ...table, staticOriginal: prepared.single }
            : table,
          checks,
          issues,
          grid,
          states,
          affected,
          wear,
          scale: design.scale,
        },
        null,
        2,
      ),
    ),
  );
  signal?.throwIfAborted();
  if (!reserveJob(root, job)) throw Error("OUTPUT_CONFLICT");
  for (const [path, bytes] of files) publish(root, path, bytes);
  const destination = out && !gapChanges ? out : undefined;
  const internal = join(job, "sheet.png");
  if (!destination) publish(root, internal, png, true);
  const output = destination
    ? publishArtOutput(root, destination, png)
    : portablePath(root, internal);
  return {
    ok: !gapChanges,
    review: issues.length > 0,
    output,
    preview: animation ? states[0].animated : comparison,
    ...(animation ? { animation } : {}),
    native,
    wear,
    card,
    report,
    states,
    affected,
    issues,
    reference: p.reference,
    source: p.source,
  };
}
