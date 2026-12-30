export function renderTexture(
  workspace: string,
  wld: unknown,
  rect: { x: number; y: number; width: number; height: number },
  maxEdge: number,
  fullBright?: boolean,
): { image: import("../../../.pi/lib/art-png.ts").PngImage; missing: string[] };
