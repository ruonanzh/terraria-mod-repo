import { readFileSync } from "node:fs";
import { join } from "node:path";
import { layout } from "./art-layout.ts";
import { decodePng } from "./art-png.ts";
import { readRequired } from "./art-tool-files.ts";
import { runAssetWorker } from "./asset-worker.ts";

type FrameLayout = {
  frameCount?: number;
  frameWidth?: number;
  frameHeight?: number;
  strideY?: number;
};

export function vanillaKey(path: string, key?: string) {
  return (
    key ??
    path
      .replaceAll("\\", "/")
      .match(/(?:^|\/)pack\/Content\/(Images\/.+)\.png$/i)?.[1]
  );
}

// Only a complete layout describes the game's sample positions. A representative
// preview rectangle can be any visible frame, not necessarily the first one.
export function replacementTable(
  key: string,
  width: number,
  height: number,
  fields: FrameLayout = {},
  food = false,
): (ReturnType<typeof layout> & { template?: string }) | undefined {
  const { frameCount, frameWidth, frameHeight, strideY } = fields;
  if (
    !frameCount ||
    !frameHeight ||
    !strideY ||
    frameWidth !== width ||
    frameHeight > strideY ||
    frameCount * strideY !== height
  )
    return;
  if (food && frameCount === 3) {
    const table = layout("item_sheet", { template: "food" }, width, height);
    table.cells[0] = [0, 0, width, frameHeight];
    return { ...table, template: "food" };
  }
  if (
    key === "Images/Item_75" &&
    width === 22 &&
    height === 208 &&
    frameCount === 8
  )
    return {
      ...layout("item_sheet", { template: "star" }, width, height),
      template: "star",
    };
  return layout(
    "static",
    {
      columns: 1,
      rows: frameCount,
      step: [width, strideY],
      sample: [width, frameHeight],
    },
    width,
    height,
  );
}

function isFood(root: string, key: string) {
  const id = key.match(/^Images\/Item_(\d+)$/)?.[1];
  if (!id) return false;
  const [header, ...rows] = readFileSync(
    join(root, "docs/game-data/items.tsv"),
    "utf8",
  ).split(/\r?\n/);
  const food = header.split("\t").indexOf("food");
  return (
    rows.find((row) => row.startsWith(id + "\t"))?.split("\t")[food] === "true"
  );
}

export async function vanillaImage(
  root: string,
  key: string,
  signal?: AbortSignal,
) {
  const { item } = await runAssetWorker<{
    item?: { png?: string; layout?: FrameLayout };
  }>(
    { cwd: root, params: { action: "extract", source: "vanilla", key } },
    signal,
  );
  if (!item?.png) throw Error("INPUT_NOT_FOUND");
  const bytes = readRequired(root, item.png);
  return { bytes, image: decodePng(bytes), layout: item.layout };
}

export async function vanillaSheet(
  root: string,
  key: string,
  signal?: AbortSignal,
) {
  const { bytes, image, layout } = await vanillaImage(root, key, signal);
  const table = replacementTable(
    key,
    image.width,
    image.height,
    layout,
    layout?.frameCount === 3 && isFood(root, key),
  );
  return { bytes, image, table };
}
