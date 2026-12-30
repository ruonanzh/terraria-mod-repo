import type { WorldData } from "./edit.mjs";
export function loadWorld(path: string): Promise<{
  raw: WorldData & {
    header: { gameMode: number; crimson: boolean; skyblockWorld: boolean };
    fileFormatHeader: { version: number };
  };
  width: number;
  height: number;
  name: string;
  seed: string;
  spawn: { x: number; y: number };
  surface: number;
  rockLayer: number;
  chests: unknown[];
}>;
