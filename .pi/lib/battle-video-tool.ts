import { rmdirSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createHash } from "node:crypto";
import { loadArkConfig } from "./ark-config-loader.ts";
import { inspectFrame } from "./battle-art.ts";
import { decodePng, encodePng, type PngImage } from "./art-png.ts";
import {
  getPalette,
  imageUri,
  jobPath,
  MAX_METADATA_BYTES,
  modFile,
  portablePath,
  publish,
  publishArtOutput,
  readChecked,
  readRequired,
  readArtReference,
  requireArtPrompt,
  reserveJob,
  type ArtSettingsSource,
  type ArtToolContext,
} from "./art-tool-files.ts";
import {
  VIDEO_CANVAS,
  VIDEO_SOURCE_SECONDS,
  decodeBattleVideo,
  findVideoDecoder,
} from "./battle-video-decode.ts";
import { askAssetPermissionResult } from "./asset-confirmation.ts";
import { MAX_DOWNLOAD_BYTES, readDownloadBody } from "./download-body.ts";
import {
  blitNearest,
  newImage,
  processStatic,
  checkStatic,
  prepareStaticReference,
  validateChromaKey,
} from "./static-art.ts";
import type { ArtParams } from "./static-art-tool.ts";

type Dependencies = {
  fetch?: typeof fetch;
  pollMs?: number;
  pollTimeoutMs?: number;
};
const paramsForVideo = {
  resolution: "480p",
  duration: VIDEO_SOURCE_SECONDS,
  ratio: "adaptive",
  generate_audio: false,
  watermark: false,
} as const;
function isMp4(bytes: Buffer): boolean {
  return bytes.length >= 20 && bytes.toString("ascii", 4, 8) === "ftyp";
}

function validTaskId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^(?!\.{1,2}$)[A-Za-z0-9_.-]{1,160}$/.test(value)
  );
}

type TaskPayload = {
  id?: unknown;
  status?: unknown;
  content?: { video_url?: unknown };
};
type TaskResponse = { status: number; payload?: TaskPayload };

function withTimeout(signal: AbortSignal | undefined, ms: number) {
  const timeout = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

async function requestArk(
  endpoint: string,
  key: string,
  submit: object | undefined,
  fetcher: typeof fetch,
  signal?: AbortSignal,
): Promise<TaskResponse> {
  try {
    signal?.throwIfAborted();
    const response = await fetcher(endpoint, {
      method: submit ? "POST" : "GET",
      redirect: "error",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: submit && JSON.stringify(submit),
      signal: withTimeout(signal, 50_000),
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      return { status: response.status };
    }
    const payload = JSON.parse(
      (await readDownloadBody(response, MAX_METADATA_BYTES)).toString("utf8"),
    ) as TaskPayload;
    return { status: response.status, payload };
  } catch {
    signal?.throwIfAborted();
    throw new Error(
      submit ? "VIDEO_SUBMIT_UNCERTAIN" : "VIDEO_POLL_UNAVAILABLE",
    );
  }
}

async function downloadMp4(
  value: unknown,
  fetcher: typeof fetch,
  signal?: AbortSignal,
): Promise<Buffer> {
  try {
    signal?.throwIfAborted();
    if (typeof value !== "string") throw new Error();
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !url.hostname.includes(".") ||
      /(?:^|\.)(?:localhost|local|internal|\d+)\.?$/i.test(url.hostname)
    )
      throw new Error();
    const response = await fetcher(url, {
      method: "GET",
      signal: withTimeout(signal, 120_000),
      redirect: "error",
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw new Error();
    }
    const bytes = await readDownloadBody(response, MAX_DOWNLOAD_BYTES);
    if (!isMp4(bytes)) throw new Error();
    return bytes;
  } catch {
    signal?.throwIfAborted();
    throw new Error("BAD_VIDEO_DOWNLOAD");
  }
}

async function pollVideo(
  endpoint: string,
  key: string,
  taskId: string,
  dependencies: Dependencies,
  signal?: AbortSignal,
): Promise<Buffer> {
  const fetcher = dependencies.fetch ?? fetch;
  const timeout = AbortSignal.timeout(
    dependencies.pollTimeoutMs ?? 12 * 60_000,
  );
  const polling = signal ? AbortSignal.any([timeout, signal]) : timeout;
  const url = endpoint + "/" + encodeURIComponent(taskId);
  try {
    while (!polling.aborted) {
      let response: TaskResponse | undefined;
      try {
        response = await requestArk(url, key, undefined, fetcher, polling);
      } catch (error) {
        if (polling.aborted) throw error;
      }
      polling.throwIfAborted();
      const task = response?.payload;
      if (task?.id !== undefined && task.id !== taskId)
        throw new Error("TASK_MISMATCH");
      if (task?.status === "succeeded")
        return await downloadMp4(task.content?.video_url, fetcher, signal);
      if (["failed", "expired", "cancelled"].includes(String(task?.status)))
        throw new Error("VIDEO_TASK_FAILED");
      if (response && [401, 403, 404].includes(response.status))
        throw new Error("VIDEO_POLL_REJECTED");
      await delay(dependencies.pollMs ?? 8000, undefined, { signal: polling });
    }
  } catch (error) {
    signal?.throwIfAborted();
    if (!timeout.aborted) throw error;
  }
  throw new Error("VIDEO_TASK_PENDING");
}

export async function runBattleVideoTool(
  workspace: string,
  mod: string,
  params: ArtParams,
  ctx: ArtToolContext,
  pi: ArtSettingsSource,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  signal?.throwIfAborted();
  const job = jobPath(workspace, mod, "video-", params.name);
  const path = (name: string) => join(job, name);
  const relative = (name: string) => portablePath(workspace, path(name));
  const write = (name: string, bytes: Buffer) =>
    publish(workspace, path(name), bytes);
  const digest = (bytes: Buffer) =>
    createHash("sha256").update(bytes).digest("hex");
  const verify = (name: string, expected: object) => {
    const actual = readChecked(workspace, path(name), MAX_METADATA_BYTES);
    if (!actual?.equals(Buffer.from(JSON.stringify(expected, null, 2))))
      throw Error("VIDEO_CACHE_MISMATCH");
  };
  const save = (name: string, value: object) =>
    write(name, Buffer.from(JSON.stringify(value, null, 2)));
  const request = relative("request.json");
  const raw = relative("source.mp4");
  const fail = (code: string) => ({ ok: false, code });
  if (params.video === "submit") {
    const reference = readArtReference(workspace, mod, params.reference);
    const palette = getPalette(workspace, mod, params.palette) ?? [];
    if (palette.length > 256) return fail("PALETTE_TOO_LARGE");
    const { isBackground } = validateChromaKey("#ff00ff", palette);
    const frame = (input: unknown, role: string) => {
      if (typeof input !== "string") throw Error("APPROVED_FRAME_REQUIRED");
      const bytes = readArtReference(workspace, mod, input);
      const check = checkStatic(
        reference,
        bytes,
        params.block as number | undefined,
      );
      if (!check.dimensions || !check.styleOk)
        throw Error("INVALID_APPROVED_FRAME");
      const { rgba } = decodePng(bytes);
      for (let i = 0; i < rgba.length; i += 4) {
        if (rgba[i + 3] && isBackground([rgba[i], rgba[i + 1], rgba[i + 2]]))
          throw Error("CHROMA_CONFLICT");
      }
      const { width, height } = check.target;
      const side = Math.max(width, height) <= 64 ? 64 : 128;
      if (width > side || height > side) throw Error("VIDEO_FRAME_TOO_LARGE");
      const x = Math.floor((side - width) / 2),
        y = Math.floor((side - height) / 2);
      const padded = newImage(side, side);
      blitNearest(padded, decodePng(bytes), x, y, 1);
      const { png } = prepareStaticReference(
        encodePng(padded),
        VIDEO_CANVAS,
        "#ff00ff",
      );
      const scale = VIDEO_CANVAS[0] / side;
      const geometry = {
        size: [width, height],
        canvas: VIDEO_CANVAS,
        scale,
        crop: [x * scale, y * scale, width * scale, height * scale],
      };
      return { role, input, geometry, png, approved: bytes };
    };
    const frames = [frame(params.source, "first_frame")];
    if (params.lastFrame !== undefined)
      frames.push(frame(params.lastFrame, "last_frame"));
    const text = {
      type: "text",
      text:
        requireArtPrompt(params.prompt) +
        " Maintain the character design, size, pixel scale, and solid magenta background of the starting frame. Fixed side camera. Perform one loop in place.",
    };
    await findVideoDecoder(signal);
    const config = await loadArkConfig(pi);
    const endpoint = config.baseUrl + "/contents/generations/tasks";
    const generation = { model: config.models.video, ...paramsForVideo };
    const snapshots = frames.map(({ role, input, geometry, png }) => {
      return {
        role,
        input,
        geometry,
        sha256: createHash("sha256").update(png).digest("hex"),
      };
    });
    const requestBytes = Buffer.from(
      JSON.stringify(
        {
          referenceSha256: digest(reference),
          out: params.videoOut && portablePath(workspace, params.videoOut),
          approvedSha256: digest(frames[0].approved),
          version: 1,
          endpoint,
          ...generation,
          text,
          snapshots,
          palette,
          block: params.block,
        },
        null,
        2,
      ),
    );
    if (requestBytes.length > MAX_METADATA_BYTES)
      return fail("METADATA_TOO_LARGE");
    if (!reserveJob(workspace, job)) return fail("OUTPUT_EXISTS");
    let durable = false;
    try {
      const consent = await askAssetPermissionResult(
        ctx,
        config,
        {
          title: "Generate Terraria animation",
          message:
            "Send the approved frames and prompt to Ark for one paid video?",
          signal,
        },
        { provider: "ark", operation: "video", model: config.models.video },
      );
      if (consent === "cancelled")
        return fail("ARK_GENERATION_CANCELLED_BY_PLAYER");
      if (consent !== "confirmed" || signal?.aborted)
        return fail("ARK_GENERATION_NOT_CONFIRMED");
      for (const { role, png } of frames) write(role + ".png", png);
      write("reference.png", reference);
      write("approved.png", frames[0].approved);
      write("request.json", requestBytes);
      durable = true;
      const created = await requestArk(
        endpoint,
        config.apiKey,
        {
          ...generation,
          content: [
            text,
            ...frames.map(({ role, png }) => ({
              role,
              type: "image_url",
              image_url: { url: imageUri(png) },
            })),
          ],
        },
        fetch,
        signal,
      );
      if (!validTaskId(created.payload?.id))
        return fail(
          created.payload ? "VIDEO_SUBMIT_UNCERTAIN" : "VIDEO_SUBMIT_REJECTED",
        );
      const taskId = created.payload.id;
      write("task-id.txt", Buffer.from(taskId));
      save("task.json", { taskId, requestSha256: digest(requestBytes) });
      return {
        ok: true,
        taskId,
        request,
        preview: relative("first_frame.png"),
        next: "Use action=resume with the saved task ID. Do not submit the job again.",
      };
    } finally {
      if (!durable)
        try {
          rmdirSync(job);
        } catch {
          /* Keep partial snapshots. */
        }
    }
  }
  if (params.video !== "resume" && params.video !== "process")
    throw Error("INVALID_VIDEO_ACTION");
  const requestBytes = readRequired(
    workspace,
    path("request.json"),
    MAX_METADATA_BYTES,
  );
  const taskId = readRequired(workspace, path("task-id.txt"), 160).toString();
  if (!validTaskId(taskId) || (params.taskId && taskId !== params.taskId))
    throw Error("INVALID_TASK");
  const binding = { taskId, requestSha256: digest(requestBytes) };
  verify("task.json", binding);
  const receipt = JSON.parse(requestBytes.toString());
  if (
    receipt?.version !== 1 ||
    !Array.isArray(receipt.snapshots) ||
    ![1, 2].includes(receipt.snapshots.length) ||
    !Array.isArray(receipt.palette) ||
    receipt.palette.length > 256
  )
    throw Error("INVALID_VIDEO_RECEIPT");
  const reference = readRequired(workspace, path("reference.png"));
  if (digest(reference) !== receipt.referenceSha256)
    throw Error("VIDEO_CACHE_MISMATCH");
  for (const [i, snapshot] of receipt.snapshots.entries()) {
    const role = i === 0 ? "first_frame" : "last_frame";
    if (
      snapshot?.role !== role ||
      digest(readRequired(workspace, path(role + ".png"))) !== snapshot.sha256
    )
      throw Error("VIDEO_CACHE_MISMATCH");
  }
  let bytes = readChecked(workspace, path("source.mp4"), MAX_DOWNLOAD_BYTES);
  if (!bytes) {
    if (params.video !== "resume") return fail("VIDEO_RESUME_REQUIRED");
    const config = await loadArkConfig(pi);
    const endpoint = config.baseUrl + "/contents/generations/tasks";
    if (receipt.endpoint !== endpoint || receipt.model !== config.models.video)
      return fail("VIDEO_ROUTE_CHANGED");
    bytes = await pollVideo(endpoint, config.apiKey, taskId, {}, signal);
    save("download.json", { ...binding, sha256: digest(bytes) });
    write("source.mp4", bytes);
  } else verify("download.json", { ...binding, sha256: digest(bytes) });
  if (params.video === "resume") {
    let output = raw;
    const target =
      params.videoOut ??
      (receipt.out && modFile(workspace, mod, receipt.out, ".mp4"));
    if (target) {
      const existing = readChecked(workspace, target, MAX_DOWNLOAD_BYTES);
      output = existing?.equals(bytes)
        ? portablePath(workspace, target)
        : publishArtOutput(workspace, target, bytes);
    }
    return {
      ok: true,
      raw,
      path: output,
      request,
      taskId,
      next: "Use action=finish with the saved task ID and frame indices.",
    };
  }
  const decoded = await decodeBattleVideo(
    await findVideoDecoder(signal),
    path("source.mp4"),
    signal,
    params.frames as number[] | undefined,
  );

  const approvedBytes = receipt.approvedSha256
    ? readRequired(workspace, path("approved.png"))
    : undefined;
  if (approvedBytes && digest(approvedBytes) !== receipt.approvedSha256)
    throw Error("VIDEO_CACHE_MISMATCH");
  const paths: string[] = [];
  const geometry = receipt.snapshots[0].geometry;
  let crop, scale;
  const convert = async (image: PngImage) => {
    const result = await processStatic(
      reference,
      encodePng(image),
      {
        geometry,
        block: receipt.block,
        palette: receipt.palette?.length ? receipt.palette : undefined,
        chromaKey: "#ff00ff",
      },
      signal,
    );
    return result;
  };
  const samples: PngImage[] = [];
  for (const [i, image] of decoded.frames.entries()) {
    const file = "frame-" + decoded.sampledFrames[i] + ".png";
    const result = await convert(image);
    const png = result.png;
    crop = result.crop;
    scale = result.scale;
    samples.push(decodePng(png));
    if (!checkStatic(reference, png, receipt.block).styleOk)
      throw Error("VIDEO_FRAME_INVALID");
    const existing = readChecked(workspace, path(file));
    if (!existing) write(file, png);
    else if (!existing.equals(png)) throw Error("FRAME_CONFLICT");
    paths.push(relative(file));
  }
  // Keep the real clip endpoints independent of an offset selection.
  const first =
    decoded.sampledFrames[0] === 0
      ? samples[0]
      : decodePng((await convert(decoded.first)).png);
  const tail = decodePng((await convert(decoded.tail)).png);
  write("first-check.png", encodePng(first));
  write("tail-check.png", encodePng(tail));
  const approved = approvedBytes ? decodePng(approvedBytes) : undefined;
  function measure(image: PngImage) {
    const stats = inspectFrame(image, receipt.palette);
    const baseline = stats.bounds ? stats.bounds[1] + stats.bounds[3] : null;
    return {
      ...stats,
      baseline,
      ok:
        !!stats.bounds &&
        checkStatic(reference, encodePng(image), receipt.block).styleOk,
    };
  }
  function differingPixels(a: PngImage, b: PngImage) {
    let changed = 0;
    for (let p = 0; p < a.rgba.length; p += 4)
      if (a.rgba.readUInt32BE(p) !== b.rgba.readUInt32BE(p)) changed++;
    return changed;
  }
  const reviewData = {
    firstFrame: 0,
    tailFrame: decoded.tailFrame,
    video: decoded.video,
    firstCheck: relative("first-check.png"),
    tailCheck: relative("tail-check.png"),
    frameChecks: samples.map(measure),
    firstValidation: measure(first),
    tailValidation: measure(tail),
    approvedValidation: approved ? measure(approved) : undefined,
    approved: approved ? relative("approved.png") : undefined,
    tailVsFirst: differingPixels(tail, first),
    tailVsApproved: approved ? differingPixels(tail, approved) : undefined,
    firstVsApproved: approved ? differingPixels(first, approved) : undefined,
    sampledEndVsFirst: differingPixels(samples.at(-1)!, samples[0]),
    uniqueOutputs: new Set(samples.map((image) => digest(image.rgba))).size,
  };
  const selection =
    (approved ? "selection-" : "review-selection-") +
    decoded.sampledFrames.join("-") +
    ".json";
  save(selection, {
    ...binding,
    raw,
    crop,
    scale,
    geometry,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    frames: decoded.sampledFrames,
    paths,
    ...reviewData,
  });
  signal?.throwIfAborted();
  const target = checkStatic(reference, reference, receipt.block).target;
  const { warnings, motion, repairs } = reviewVideoMotion(
    samples,
    approved,
    receipt.palette,
    /\b(?:walk(?:s|ing|ed)?|strid(?:e|es|ing))\b/i.test(
      receipt.text?.text ?? "",
    ),
    target.block,
    target.origin,
  );
  const candidates = repairs.map((image, index) => {
    if (!image) return null;
    const file = "fringe-v2-" + decoded.sampledFrames[index] + ".png";
    const png = encodePng(image);
    if (!checkStatic(reference, png, receipt.block).styleOk) return null;
    write(file, png);
    return relative(file);
  });
  const reviewFile = "motion-v2-" + decoded.sampledFrames.join("-") + ".json";
  const observations = motion.map((m, i) => ({
    ...m,
    sourceFrame: decoded.sampledFrames[i],
    candidate: candidates[i],
  }));
  save(reviewFile, {
    version: 2,
    ...binding,
    selection: relative(selection),
    warnings,
    observations,
  });
  const advice = [];
  if (warnings.includes("NO_SILHOUETTE_MOTION"))
    advice.push(
      "The walk outline stays fixed. Reselect cached frames or repair poses locally.",
    );
  if (warnings.includes("CHROMA_FRINGE"))
    advice.push(
      "Compare purple edges with the approved colors and any cleanup candidates. Keep intentional violet.",
    );
  if (
    !approved ||
    !reviewData.tailValidation.ok ||
    !reviewData.firstValidation.ok
  )
    advice.push(
      "Compare the clip endpoints with the approved pose before assembly.",
    );
  return {
    ok: true,
    warnings,
    observations,
    motionReport: relative(reviewFile),
    next: advice.join(" ") || undefined,
    raw,
    request,
    taskId,
    frames: decoded.sampledFrames,
    paths,
    ...reviewData,
    review:
      warnings.length > 0 ||
      !approved ||
      !reviewData.tailValidation.ok ||
      !reviewData.firstValidation.ok,
    preview: paths[0],
    selection: relative(selection),
    geometry,
    crop,
    scale,
  };
}

// Pixel counts use native coordinates. A different RGB hash need not imply a different pose.
export function reviewVideoMotion(
  samples: PngImage[],
  approved: PngImage | undefined,
  palette: string[],
  walk: boolean,
  block = 1,
  origin: readonly number[] = [0, 0],
) {
  const violet = (r: number, g: number, b: number) => Math.min(r, b) - g;
  const protectedColors: number[][] = palette.map((c) =>
    Array.from(Buffer.from(c.slice(1), "hex")),
  );
  if (approved)
    for (let p = 0; p < approved.rgba.length; p += 4) {
      const r = approved.rgba;
      if (r[p + 3] && violet(r[p], r[p + 1], r[p + 2]) > 10)
        protectedColors.push([r[p], r[p + 1], r[p + 2]]);
    }
  // Avoid suppressing legitimate violet designs, including colors altered by video compression.
  const protect = protectedColors.some(([r, g, b]) => violet(r, g, b) > 10);
  const repairs: (PngImage | undefined)[] = [];
  const motion = samples.map((image, i) => {
    const { rgba, width, height } = image;
    const prev = samples[(i + samples.length - 1) % samples.length].rgba;
    let occupancy = 0,
      sx = 0,
      sy = 0,
      baseline = 0,
      outlineDelta = 0,
      rgbDelta = 0,
      fringePixels = 0,
      repairedPixels = 0;
    const edge = new Set<number>();
    let repair: PngImage | undefined;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const p = 4 * (y * width + x);
        const visible = !!rgba[p + 3];
        if (visible !== !!prev[p + 3]) outlineDelta++;
        if (!visible) continue;
        if (prev[p + 3] && rgba.readUIntBE(p, 3) !== prev.readUIntBE(p, 3))
          rgbDelta++;
        occupancy++;
        sx += x + 0.5;
        sy += y + 0.5;
        baseline = y + 1;
        if (protect || violet(rgba[p], rgba[p + 1], rgba[p + 2]) < 32) continue;
        const neighbors = [
          x ? p - 4 : -1,
          x + 1 < width ? p + 4 : -1,
          y ? p - 4 * width : -1,
          y + 1 < height ? p + 4 * width : -1,
        ];
        if (!neighbors.some((n) => n >= 0 && !rgba[n + 3])) continue;
        const bx = x - ((x - origin[0] + block) % block),
          by = y - ((y - origin[1] + block) % block);
        if (bx >= 0 && by >= 0 && bx + block <= width && by + block <= height)
          edge.add(4 * (by * width + bx));
      }
    fringePixels = edge.size * block * block;
    // A candidate only. Keep alpha and the native logical grid by replacing edge blocks.
    if (fringePixels && approved) {
      repair = { ...image, rgba: Buffer.from(rgba) };
      for (const p of edge) {
        let nearest = -1,
          distance = Infinity;
        const x = (p / 4) % width,
          y = Math.floor(p / 4 / width);
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            if (x + dx < 0 || x + dx >= width || y + dy < 0 || y + dy >= height)
              continue;
            const n = p + 4 * (dy * width + dx);
            if (!rgba[n + 3] || violet(rgba[n], rgba[n + 1], rgba[n + 2]) > 10)
              continue;
            const d = dx * dx + dy * dy;
            if (d < distance) {
              nearest = n;
              distance = d;
            }
          }
        if (nearest >= 0)
          for (let j = 0; j < block; j++)
            for (let i = 0; i < block; i++) {
              rgba.copy(
                repair.rgba,
                p + 4 * (j * width + i),
                nearest,
                nearest + 3,
              );
              repairedPixels++;
            }
      }
    }
    repairs.push(repairedPixels ? repair : undefined);
    return {
      occupancy,
      outlineDelta,
      rgbDelta,
      baseline: baseline || null,
      centroid: occupancy ? [sx / occupancy, sy / occupancy] : null,
      fringePixels,
      repairedPixels,
    };
  });
  const warnings: string[] = [];
  if (walk && samples.length > 1 && motion.every((m) => !m.outlineDelta))
    warnings.push("NO_SILHOUETTE_MOTION");
  if (motion.some((m) => m.fringePixels)) warnings.push("CHROMA_FRINGE");
  return { warnings, motion, repairs };
}
