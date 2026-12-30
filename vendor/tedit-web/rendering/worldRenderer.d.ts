type Rect = { x: number; y: number; width: number; height: number };
type VisibleLayers = Readonly<Record<number, boolean>>;

export function renderRect(
  world: { header: { worldSurface: number; rockLayer: number }; tiles: { width: number; height: number } },
  visible: VisibleLayers,
  rect: Rect,
): ArrayBuffer;
