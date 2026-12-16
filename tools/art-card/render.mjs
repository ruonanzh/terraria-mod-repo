import { readPngSize } from "../../.pi/lib/art-png.ts";
const escape = (text) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const img = (bytes, w, h, alt) =>
  `<img src="data:image/png;base64,${bytes.toString("base64")}" width="${w}" height="${h}" alt="${escape(alt)}">`;
export function renderArtCard(name, original, asset, zoom, sheet) {
  function preview(bytes, title, scale) {
    const { width, height } = readPngSize(bytes);
    return (
      '<div class="large">' +
      img(bytes, width * scale, height * scale, title) +
      "</div>"
    );
  }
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
                escape(timing) +
                "</p>"
              : "") +
            preview(strip, name + " frames", Math.min(zoom, 2)) +
            "</section>",
        )
        .join("") +
      "</main><h2>Complete sheets</h2>"
    : "";

  function iconViews(bytes, title) {
    const { width: w, height: h } = readPngSize(bytes);
    const view = img(bytes, w, h, title);
    return `<section><h2>${escape(title)}</h2><div class="large">${img(bytes, w * zoom, h * zoom, title)}</div><p>${w} × ${h} · ${zoom}×</p>
  <div class="native"><span>${view}</span><span>${view}</span> 1×</div></section>`;
  }
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(name)}</title><style>
:root{--ground:#111827;--panel:#1d2940;--frame:#405570;--accent:#49c6b9;--heading:#f4eddb;--text:#f7f3ee}
*{box-sizing:border-box}body{margin:auto;padding:24px;max-width:1200px;background:var(--ground);color:var(--text);font:16px/1.5 system-ui,sans-serif}
h1,h2{color:var(--heading);font-family:serif}main{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(350px,100%),1fr))}
section,textarea{background:var(--panel);border:1px solid var(--frame);padding:16px;min-width:0}
img{image-rendering:pixelated;display:block}.large,.native{overflow:auto}.native{display:flex;align-items:center;gap:8px}.native span{padding:8px;background:#eee}.native span+span{background:#161616}
label{display:block;color:var(--accent);margin-top:20px}textarea{width:100%;font:inherit;color:var(--text)}
</style><body><h1>${escape(name)}</h1>${review}<main>${iconViews(original, "Original")}${iconViews(asset, "Proposal")}</main>
<label>What should change?<textarea name="feedback" rows="4"></textarea></label></body></html>`;
}
