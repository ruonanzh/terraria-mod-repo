export interface WorldData {
  header: {
    worldSurface: number;
    rockLayer: number;
    spawnTileX: number;
    spawnTileY: number;
  };
  worldTiles: { tiles: { width: number; height: number } };
}
export function open(manifest: string): Promise<{ wld: WorldData }>;
export function save(world: { wld: WorldData }): Promise<void>;
