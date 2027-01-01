import { realpathSync } from "node:fs";
import { basename, extname, join, resolve, sep } from "node:path";
import { renderSceneCard } from "../../tools/art-card/scene.ts";
import type { SceneCard, SceneType } from "../../tools/art-card/scene-data.ts";
import { comparisonImage, frameRow, imagePair, zoomLabel } from "./art-context.ts";
import { decodePng, encodeApng } from "./art-png.ts";
import {
  previewProject,
  pathParts,
  portablePath,
  publishArtOutput,
  readArtReference,
  type ArtToolContext,
} from "./art-tool-files.ts";
import { runAssetWorker } from "./asset-worker.ts";
import { vanillaKey } from "./replacement-layout.ts";
import { previewGrid } from "./static-art.ts";

export type SceneInput = {
  type: SceneType;
  source: string;
  key?: string;
  itemId?: number;
  frame?: number;
};
type Rendered = Partial<SceneCard> & {
  particles?: boolean;
  supports?: string[];
};

function sceneDescription(scene: SceneCard) {
  const { type, itemName, itemId, style } = scene;
  if (scene.staticSample) return itemName + ".";
  if (type === "furniture") {
    return `${itemName} (${itemId === undefined ? "" : "item " + itemId + ", "}style ${style}).`;
  }
  const material = itemName?.toLowerCase().replace(/ (block|wall)$/, "");
  const what =
    type === "grass"
      ? `${itemName || "Grass"} on ${scene.soilName?.toLowerCase().replace(/ block$/, "") || "soil"}, including edges and corners.`
      : "Connected " +
        (material ? material + " " : "") +
        (type === "wall" ? "walls around an opening." : "blocks.");
  return what + " Texture variants may differ in the game.";
}

function playerPoses(scene: SceneCard) {
  const actions = (scene.actions ?? []).map(({ name, frames }) => ({
    name,
    poses: [...new Set(frames.map(i => scene.frames[i].pose!))],
  }));
  actions.sort((a, b) => a.poses[0] - b.poses[0]);
  const labels = actions.map(({ name, poses }) => {
    const last = poses[poses.length - 1];
    const range = poses.length > 1 && last - poses[0] === poses.length - 1
      ? poses[0] + "–" + last : poses.join(", ");
    return name + " " + range;
  });
  return "Player poses: " + labels.join(", ") + ".";
}

function wearableAnimation(scene: SceneCard) {
  const stand = scene.actions?.find(a => a.name === "Stand")?.frames[0];
  const steps = (scene.actions ?? []).flatMap(({ name, frames }) => {
    const indices = name === "Swing" && stand !== undefined ? [stand, ...frames] : frames;
    return indices.map(index => ({
      index,
      ticks: (index === stand && frames.length === 1) || name === "Jump" ? 3 : 1,
    }));
  });
  if (stand !== undefined) steps.push({ index: stand, ticks: 2 });
  return encodeApng(steps.map(({ index, ticks }) => ({
    get image() {
      const { before, after } = scene.frames[index];
      return frameRow([decodePng(before), decodePng(after)], 600, 300, 8).canvas;
    },
    delay: [ticks, 10] as const,
  })), true);
}

function captions(scene: SceneCard) {
  const { key, type, frames, selected, companion, companionFromPack } = scene;
  const { pose, wing } = frames[selected];
  const action = scene.actions?.find((a) => a.frames.includes(selected))?.name;
  const from = companionFromPack ? "this pack" : "the game";
  if (type === "mount") {
    if (scene.staticPose || scene.playerHidden) {
      const { part, frame } = scene.staticPose ?? {};
      const extra =
        part &&
        (scene.layerName === "frontTextureExtra" ||
          (part === "eye" && scene.layerName === "frontTexture"));
      const layer = extra ? part[0].toUpperCase() + part.slice(1) : "Mount";
      const first = `${layer} layer, frame ${extra ? frame : pose} (${scene.totalFrames} frames total).`;
      const second = scene.playerHidden
        ? `Transformation preview. Frame ${pose}.`
        : `Riding preview. Body frame ${pose}` +
          (part ? `, ${part} frame ${frame}.` : ".");
      return [first, second];
    }
    const wings = scene.layerName === "backTextureExtra" && wing != null;
    const layer = wing == null ? "Mount" : wings ? "Wing" : "Body";
    const first = `${layer} layer, frame ${wings ? wing : pose} (${scene.totalFrames} frames total).`;
    let second =
      action === "Fly" ? "Same rider in flight." : "Same rider and pose.";
    if (wing != null) second += ` Body frame ${pose}, wing frame ${wing}.`;
    if (companion && companionFromPack) {
      const pair =
        wing == null
          ? "The related layer uses"
          : wings
            ? "The body uses"
            : "The wings use";
      second += ` ${pair} ${companion} from ${from}.`;
    }
    return [first, second];
  }
  if (type !== "wearable") return [sceneDescription(scene)];
  const layer = key.startsWith("Images/Player_Hair")
    ? "Hair before character tinting"
    : key.startsWith("Images/Player_")
      ? (key.endsWith("_0") ? "Head" : "Player layer") +
        " before character tinting"
      : key.startsWith("Images/Acc_Back_")
        ? "Back layer"
        : key.startsWith("Images/Armor/")
          ? "Body armor"
          : "Equipment layer";
  const first =
    layer +
    ", " +
    (pose === 0
      ? "standing pose"
      : (action?.toLowerCase() || "player") + " pose " + pose) +
    ".";
  let second = layer.startsWith("Hair")
    ? "Same character and hair color setting."
    : key.startsWith("Images/Player_")
      ? "Same character with the same skin color setting."
      : layer === "Body armor"
        ? "Same character wearing the armor."
        : "Same character and pose.";
  if (companion) {
    const part = companion.startsWith("Images/Acc_Front_")
      ? "front"
      : "related";
    second += ` The ${part} layer uses ${companion} from ${from}.`;
  }
  return [first, second];
}

function previewImages(scene: SceneCard, width: number, height: number) {
  const { type, key, frames, selected } = scene;
  const { before, after, layerBefore, layerAfter } = frames[selected];
  const pairs = [[before, after]];
  if (layerBefore && layerAfter) pairs.unshift([layerBefore, layerAfter]);
  const words = captions(scene);
  if (type === "mount" && scene.originalLayers?.length)
    words[1] +=
      "\n\nNOTE: This mount also uses these original Terraria textures:\n" +
      scene.originalLayers.join("\n");
  const intro =
    `Offline ${type} preview. ${key} (${width} × ${height} px).\nLeft: Original. Right: Replacement.` +
    (type === "wearable" ? "\n" + playerPoses(scene) :
      type === "mount" && words.length === 2 ? " Frame numbers start at 0." : "") +
    "\n";
  return pairs.map(([a, b], i) => {
    const { imagePreview, scale, previewWidth, previewHeight } = imagePair(
      decodePng(a),
      decodePng(b),
    );
    const name =
      pairs.length === 2
        ? "Image " + (i + 1)
        : scene.staticSample
          ? "Static sample"
          : "Sample scene";
    return {
      image: imagePreview,
      caption:
        (i ? "" : intro) +
        `${name} (${zoomLabel(scale)}, ${previewWidth} × ${previewHeight} px): ${words[i]}`,
    };
  });
}

export async function previewScene(
  input: SceneInput,
  ctx: ArtToolContext,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const { source, type, itemId } = input;
  const cwd = resolve(ctx.cwd),
    root = realpathSync.native(cwd);
  const mod = previewProject(ctx, root);
  const path = source.startsWith(cwd + sep)
    ? portablePath(cwd, source)
    : source.replaceAll("\\", "/");
  const finished = readArtReference(root, mod, path);
  const image = decodePng(finished);
  const { width, height } = image;
  const supplied = vanillaKey(path, input.key);
  const result = supplied || (type === "furniture" && itemId !== undefined)
    ? await runAssetWorker<Rendered>(
        {
          cwd: root,
          mod,
          key: supplied ? pathParts(supplied).join("/") : undefined,
          type,
          itemId,
          bytes: finished,
        },
        signal,
        new URL("../../tools/scene/worker.mjs", import.meta.url),
      )
    : {};
  signal?.throwIfAborted();
  const key = supplied ?? result.key;
  const original = result.original && Buffer.from(result.original);
  const base = original && decodePng(original);
  const grid = previewGrid(image, base, result.frames?.flatMap(f => f.boxes));
  if (!key || !original || !result.frames?.length) {
    const imagePreview = base
      ? imagePair(base, image).imagePreview
      : comparisonImage([[image]]).image;
    if (
      base &&
      base.width === width &&
      base.height === height &&
      (type === "furniture" ||
        type === "block" ||
        type === "grass" ||
        type === "wall")
    ) {
      const sceneFallback = result.particles
        ? "NOTE: Terraria draws this effect with particles."
        : "NOTE: Showing the original and replacement sheets only.";
      return {
        ok: true,
        path,
        key,
        width,
        height,
        sceneFallback,
        imagePreview,
        ...grid,
      };
    }
    const [sceneFallback, next] = !key
      ? [
          "The vanilla resource key is missing. Showing the input PNG only.",
          "Supply key or use the Resource Pack path.",
        ]
      : [
          `Scene preview unavailable for ${key}. Showing the available textures only.`,
          "Check the resource key and the original layout.",
        ];
    return {
      ok: false,
      path,
      key,
      width,
      height,
      sceneFallback,
      next,
      imagePreview,
      ...grid,
    };
  }
  // Worker messages contain Uint8Arrays. Convert the PNGs back to Buffers for the card.
  const frames = result.frames.map((f) => ({
    ...f,
    before: Buffer.from(f.before),
    after: Buffer.from(f.after),
    layerBefore: f.layerBefore && Buffer.from(f.layerBefore),
    layerAfter: f.layerAfter && Buffer.from(f.layerAfter),
  }));
  const visible = frames.findIndex((f) => !f.before.equals(f.after));
  const pose = type === "wearable" ? input.frame : undefined;
  const selected = pose === undefined
    ? Math.max(0, visible)
    : frames.findIndex(f => f.pose === pose);
  const name = basename(path, extname(path));
  const scene: SceneCard = {
    ...result,
    type,
    key,
    original,
    finished,
    frames,
    selected,
    name: result.itemName || basename(key),
  };
  if (selected < 0) throw Error("INVALID_FRAME: " + playerPoses(scene));
  const artPreview = previewImages(scene, width, height);
  const { supports } = result;
  if (type === "furniture" && supports?.length) {
    const plural = supports.length > 1;
    artPreview[0].caption +=
      `\nThe wooden ${supports.join(" and ")} ${plural ? "are" : "is"} part of the preview scene.\n` +
      `${plural ? "They are" : "It is"} not part of the furniture texture.`;
  }
  if (!mod || pose !== undefined)
    return { ok: true, artPreview, ...grid, key, frame: frames[selected].pose };
  let sceneNote;
  if (type === "wearable" || type === "mount") {
    if (visible < 0)
      sceneNote = "NOTE: No visible change in the sampled poses.";
    else if (selected) {
      const start =
        type === "wearable" && frames[0].pose === 0
          ? "the standing pose"
          : "the first pose";
      const action = scene.actions
        ?.find((a) => a.frames.includes(selected))
        ?.name.toLowerCase();
      sceneNote = `NOTE: No visible change in ${start}. Showing ${action ? action + " " : ""}frame ${frames[selected].pose}.`;
    }
  }
  const card = publishArtOutput(
    root,
    join(mod, ".preview", name + ".modpage.html"),
    Buffer.from(renderSceneCard(scene)),
  );
  const preview = publishArtOutput(
    root,
    resolve(root, card.replace(/\.modpage\.html$/, ".preview.png")),
    frames[selected].after,
  );
  const animationPreview = type === "wearable" && frames.length > 1
    ? publishArtOutput(root, resolve(root, card.replace(/\.modpage\.html$/, ".preview.apng")), wearableAnimation(scene))
    : undefined;
  return {
    ok: true,
    path,
    card,
    preview,
    animationPreview,
    width,
    height,
    key,
    artPreview,
    sceneNote,
    ...grid,
    frame: frames[selected].pose,
    wing: frames[selected].wing,
    itemId: scene.itemId,
    style: scene.style,
  };
}
