export function renderArtCard(
  name: string,
  original: Buffer,
  asset: Buffer,
  zoom: number,
  sheet?: {
    views: { name: string; strip: Buffer; loop?: Buffer; timing?: string }[];
    tryOn?: Buffer;
  },
): string;
