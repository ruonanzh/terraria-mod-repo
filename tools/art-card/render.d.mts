import type { ItemScenes } from "../../.pi/lib/item-scenes.ts";

export function renderArtCard(
  name: string,
  original: Buffer | undefined,
  asset: Buffer,
  zoom: number,
  sheet?: {
    views: { name: string; strip: Buffer; loop?: Buffer; timing?: string }[];
    animation?: import("../../.pi/lib/item-animation.ts").ItemAnimation;
    tryOn?: Buffer;
  },
  item?: ItemScenes | null,
): string;
