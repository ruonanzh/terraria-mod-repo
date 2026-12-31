export type SceneType = "wearable" | "mount" | "furniture" | "block" | "grass" | "wall";

export interface SceneFrame {
  before: Buffer;
  after: Buffer;
  boxes: [number, number, number, number][];
  pose?: number;
  wing?: number;
  layerBefore?: Buffer;
  layerAfter?: Buffer;
}

export interface SceneCard {
  name: string;
  key: string;
  type: SceneType;
  original: Buffer;
  finished: Buffer;
  frames: SceneFrame[];
  selected: number;
  actions?: { name: string; frames: number[]; duration?: number }[];
  itemId?: number;
  style?: number;
  styles?: { total: number; shown: number[] };
  styleNames?: ({ itemName: string; itemNameZh?: string } | undefined)[];
  staticSample?: boolean;
  directions?: boolean;
  hasControl?: boolean;
  soilName?: string;
  totalFrames?: number;
  layerName?: string;
  playerHidden?: boolean;
  staticPose?: { part?: string; frame?: number };
  itemName?: string;
  itemNameZh?: string;
  companion?: string;
  companionFromPack?: boolean;
  originalLayers?: string[];
}
