export function comparisonCaption(p: {
  type: string;
  key?: string;
  width: number;
  height: number;
  frames: number;
  frameWidth: number;
  frameHeight: number;
  strideY?: number;
  bottomMargin?: string;
  actions?: Record<string, number[]>;
  zoom: string;
  wrapped: boolean;
  scenes: boolean;
  original: boolean;
}) {
  const size = `${p.width} × ${p.height} px`;
  const name = p.type.replaceAll("_", " ");
  const lines = [`Offline ${name} ${p.original ? "comparison" : "preview"}.`];
  if (p.original) lines.push("Original: " + p.key, "Original sheet: " + size);
  lines.push("Finished sheet: " + size);
  if (p.frames > 1) {
    if (p.type !== "food")
      lines.push(`Frame size: ${p.frameWidth} × ${p.frameHeight} px`);
    lines.push("Frames: " + p.frames);
    if (p.strideY && p.strideY !== p.frameHeight)
      lines.push("Stride: " + p.strideY + " px");
  }
  if (p.bottomMargin)
    lines.push("Bottom transparent margin: " + p.bottomMargin + " px");
  if (p.actions)
    lines.push(
      "Actions: " +
        Object.entries(p.actions)
          .map(([name, indices]) => name + " [" + indices.join(", ") + "]")
          .join(", "),
    );
  if (p.original)
    lines.push(
      "",
      p.wrapped
        ? "Top group: original frames. Bottom group: replacement frames. Read each group from left to right, then from top to bottom."
        : "Top row: original frames.\nBottom row: replacement frames.",
    );
  if (p.scenes)
    lines.push(
      p.type === "food"
        ? "Inventory, held and plated."
        : "Inventory slot and world drop.",
    );
  else if (p.frames > 1) lines.push("Frames are in sprite sheet order.");
  lines.push("Preview: " + p.zoom + " nearest-neighbor.");
  return lines.join("\n");
}
