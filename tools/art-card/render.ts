import type { ItemScenes, ScenePair } from "../../.pi/lib/item-scenes.ts";
import { readPngSize } from "../../.pi/lib/art-png.ts";
export { renderComparisonCard, type ComparisonCard } from "./comparison.ts";
const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const img = (bytes: Buffer, w: number, h: number, alt: string) =>
  `<img src="data:image/png;base64,${bytes.toString("base64")}" width="${w}" height="${h}" alt="${escape(alt)}">`;
function itemViews(item: ItemScenes | null | undefined, compare: boolean) {
  if (item === undefined) return "";
  if (!item)
    return compare
      ? '<p class="notice">Game textures unavailable. Only the sprite comparison is shown.</p>'
      : '<p class="notice">Game textures unavailable.</p>';

  function row(pair: ScenePair, title: string, scale = 2) {
    const { width, height } = readPngSize(pair.original);
    const cell = (bytes: Buffer, label: string) =>
      `<td>${img(bytes, width * scale, height * scale, title + " · " + label)}</td>`;
    return `<tr><th scope="row">${title}</th>${compare ? cell(pair.original, "Original") : ""}${cell(pair.finished, compare ? "Proposal" : "Finished")}</tr>`;
  }
  const { right, left } = item;
  const shown = item.held === "shown" && right && left;
  return `<section class="scenes">
<h2>Item preview</h2><p>Offline simulation. Appearance in Terraria may differ.</p>
<table><thead><tr><td></td>${compare ? '<th scope="col">Original</th><th scope="col">Proposal</th>' : '<th scope="col">Finished</th>'}</tr></thead>
<tbody>${row(item.slot, "Inventory slot", 3)}${row(item.world, "World drop")}
${shown ? row(right, "Held item · Facing right") + row(left, "Held item · Facing left") : ""}
</tbody></table>
${shown ? "" : item.held === "hidden" ? "<p>This item is hidden while in use.</p>" : "<p>Held preview pending. Check the pose in Terraria.</p>"}
${item.clipped ? '<p class="notice">Some pixels fall outside the preview. Check the item in Terraria.</p>' : ""}
</section>`;
}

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
): string {
  function preview(bytes: Buffer, title: string, scale: number) {
    const { width, height } = readPngSize(bytes);
    return (
      '<div class="large">' +
      img(bytes, width * scale, height * scale, title) +
      "</div>"
    );
  }
  const a = sheet?.animation;
  const facts = a
    ? `<p>${escape(a.animation ?? "Custom")} · ${a.frames} frames · ${a.frameWidth} × ${a.frameHeight} px · ${a.gap} px gap after each frame · ${a.ticksPerFrame} ticks per frame · ${a.duration} s per loop · World drop: ${a.world ? "animated" : "static image"}</p>`
    : "";
  const review = sheet
    ? "<h2>State previews</h2><main>" +
      (sheet.tryOn
        ? "<section><h2>Try-on</h2>" +
          preview(sheet.tryOn, "Try-on", zoom) +
          "</section>"
        : "") +
      sheet.views
        .map(
          ({ name, strip, loop, timing }) =>
            "<section><h2>" +
            escape(name) +
            "</h2>" +
            (loop
              ? preview(loop, name + " loop", zoom) +
                "<p>" +
                escape(timing!) +
                "</p>"
              : "") +
            preview(strip, name + " frames", Math.min(zoom, 2)) +
            "</section>",
        )
        .join("") +
      "</main>"
    : "";

  function iconViews(bytes: Buffer, title: string) {
    const { width: w, height: h } = readPngSize(bytes);
    const view = img(bytes, w, h, title);
    return `<section><h2>${escape(title)}</h2><div class="large">${img(bytes, w * zoom, h * zoom, title)}</div><p>${w} × ${h} · ${zoom}×</p>
  <div class="native"><span>${view}</span><span>${view}</span> 1×</div></section>`;
  }
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(name)}</title><style>
body.art-document{margin:0;background:#111827}
.art-card{--ground:#111827;--panel:#1d2940;--frame:#405570;--accent:#49c6b9;--heading:#f4eddb;--text:#f7f3ee}
.art-card,.art-card *{box-sizing:border-box}.art-card{container-type:inline-size;margin:auto;padding:24px;max-width:1200px;background:var(--ground);color:var(--text);font:16px/1.5 system-ui,sans-serif}
.art-card h1,.art-card h2{color:var(--heading);font-family:serif}.art-card main{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(350px,100%),1fr))}
.art-card section,.art-card textarea{background:var(--panel);border:1px solid var(--frame);padding:16px;min-width:0}
.art-card img{image-rendering:pixelated;display:block}.art-card .large,.art-card .native{overflow:auto}.art-card .native{display:flex;align-items:center;gap:8px}.art-card .native span{padding:8px;background:#eee}.art-card .native span+span{background:#161616}
.art-card label{display:block;color:var(--accent);margin-top:20px}.art-card textarea{width:100%;font:inherit;color:var(--text)}
${
  item === undefined
    ? ""
    : `
.art-card{max-width:960px;padding:clamp(10px,3vw,24px);overflow-wrap:anywhere}
.art-card main:last-of-type section{text-align:center}.art-card .large img{margin:auto;max-width:none}.art-card .native{justify-content:safe center}.art-card .native img{max-width:none}
.art-card thead td{width:24%}
.art-card h1,.art-card h2{margin:0 0 12px;font-family:inherit;line-height:1.2}.art-card h2{font-size:20px}
.art-card h1:before{content:"";display:inline-block;width:8px;height:8px;margin:0 18px 6px 8px;background:#e0fff4;box-shadow:-6px 0 var(--accent),6px 0 var(--accent),0 -6px var(--accent),0 6px var(--accent)}
.art-card .scenes{margin-bottom:24px;padding:clamp(8px,2vw,20px);border-top:3px solid var(--accent)}
.art-card .scenes p{margin:8px 0;color:#c2d1e5;font-size:14px}
.art-card table{width:100%;border-collapse:collapse;table-layout:fixed}
.art-card th,.art-card td{padding:8px;border-bottom:1px solid var(--frame)}
.art-card th{font-size:15px;font-weight:600}.art-card thead th:last-child{color:var(--accent)}
.art-card tbody th{text-align:left}.art-card tbody td{background:#152037}.art-card tbody td+td{border-left:1px solid var(--frame)}
.art-card td img{margin:auto}
.art-card p.notice,.art-card .scenes p.notice{padding:10px;background:#362d26;color:#ffda93;border-left:3px solid #ffc863}
@container(max-width:710px){
.art-card tr{display:grid;grid-template-columns:${original ? "1fr 1fr" : "1fr"}}.art-card thead td{display:none}
.art-card tbody th{grid-column:1/-1;text-align:center;font-size:14px}
.art-card td{padding:6px 0;display:grid;place-items:center}
}
@container(max-width:500px){.art-card td img{width:112px;height:auto;max-width:100%}.art-card td img[width="156"]{width:104px}}
`
}
</style><body class="art-document"><div class="art-card"><h1>${escape(name)}</h1>${facts}${itemViews(item, Boolean(original))}${review}${original && item !== undefined ? "<h2>Sprite comparison</h2>" : sheet ? "<h2>Complete sheets</h2>" : ""}<main>${original ? iconViews(original, "Original") : ""}${iconViews(asset, original ? "Proposal" : "Finished")}</main>
<label>What should change?<textarea name="feedback" rows="4"></textarea></label></div></body></html>`;
}
