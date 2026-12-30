import type { WorldData } from "./edit.mjs";
export function survey(world: WorldData): {
  tileCounts: Record<number, number>;
  surfaceProfile: (number | null)[];
  surfaceBiomes: object[];
  waterBodies: object[];
};
