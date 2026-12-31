import { readPngSize } from "../../.pi/lib/art-png.ts";
import {
  cardImages,
  escape,
  label,
  playbackControls,
  playbackStyles,
  radio,
} from "./comparison.ts";
import type { SceneCard } from "./scene-data.ts";

const titles = {
  wearable: "Try-on preview",
  mount: "Mount preview",
  furniture: "Furniture preview",
  block: "Block preview",
  grass: "Grass preview",
  wall: "Wall preview",
};
const actionNames = new Set(["Stand", "Walk", "Run", "Fly", "Jump", "Idle", "Swim", "Animation"]);

function notes(input: SceneCard) {
  const { type, key, companion, companionFromPack, directions } = input;
  const text: string[] = [];
  if (type === "wearable" || type === "mount") {
    if (input.playerHidden)
      text.push(label("Terraria hides the player in this form."));
    if (companion) {
      text.push(
        `${label(companionFromPack ? "Related layer from this pack" : "Related layer from Terraria")} · ${escape(companion)}`,
      );
    }
    if (key.startsWith("Images/Player_Hair"))
      text.push(label("Both previews use the same hair color."));
    else if (key.startsWith("Images/Player_"))
      text.push(label("Both previews use the same skin color."));
    if (input.frames.every((f) => f.before.equals(f.after))) {
      text.push(label("No visible change in the sampled poses."));
    } else if (input.frames.some((f) => f.pose === 0 && f.before.equals(f.after))) {
      text.push(label("No visible change while standing. Try another pose."));
    }
  } else if (type === "furniture") {
    if (input.styles) {
      text.push(
        input.styles.shown
          .map((style, i) => {
            const name = input.styleNames?.[i];
            const zh = name?.itemNameZh ? ` data-label data-game-zh="${escape(name.itemNameZh)}"` : "";
            return `#${style}` + (name ? ` <span${zh}>${escape(name.itemName)}</span>` : "");
          })
          .join(" · "),
      );
    }
    if (directions) text.push(label("Both directions are shown."));
    if (input.hasControl) text.push(label("Another style appears alongside for comparison."));
  } else {
    text.push(label("Terraria may use different texture variants."));
  }
  return text.length ? `<p>${text.join(" ")}</p>` : "";
}

export function renderSceneCard(input: SceneCard): string {
  const { name, key, original, finished, type, frames, selected } = input;
  const { width, height } = readPngSize(original);
  const { width: w, height: h } = readPngSize(frames[selected].after);
  const character = type === "wearable" || type === "mount";
  const zoom =
    character || input.staticSample || input.styles
      ? Math.max(1, Math.min(5, Math.floor(320 / h), Math.floor(380 / w)))
      : 1;
  const { texture, imageStyles } = cardImages();
  // One discrete animation drives both sides, the native views and all sheet markers.
  const cells = frames.map(
    ({ before, after }, i) => `--cell:${i};--before:${texture(before)};--after:${texture(after)}`,
  );
  const rules: string[] = [];
  let controls = "";
  if (frames.length > 1) {
    const actions = input.actions?.length
      ? input.actions
      : [{ name: "Animation", frames: frames.map((_, i) => i) }];
    const defaultAction =
      actions.find((a) => a.frames.length > 1 && a.frames.includes(selected)) ??
      actions.find((a) => a.frames.length > 1) ??
      actions[0];
    const buttons = actions.map((action, i) => {
      const duration = action.duration ?? action.frames.length / 10;
      const steps = action.frames
        .map((index, j) => `${(100 * j) / action.frames.length}%{${cells[index]}}`)
        .join("");
      rules.push(`@keyframes scene-${i}{${steps}100%{${cells[action.frames[0]]}}}
.comparison:has([name=action][value="${i}"]:checked){animation:scene-${i} calc(${duration}s * var(--rate)) steps(1,end) infinite}`);
      const title = actionNames.has(action.name) ? label(action.name) : escape(action.name);
      return radio("action", i, title, action === defaultAction);
    });
    const wings = frames.some((f) => f.wing != null);
    // Animated accessories can change their sheet row while the player holds one pose.
    const layered =
      !wings &&
      new Set(frames.map((f) => f.pose)).size < frames.length &&
      frames.every((f) => f.pose != null && f.boxes.length === 1);
    const choices = frames.map(({ pose, wing, boxes }, i) => {
      rules.push(`.comparison:has([name=pose][value="${i}"]:checked){animation:none;${cells[i]}}`);
      const layer = layered ? Math.floor(boxes[0][1] / boxes[0][3]) : wing;
      return radio(
        "pose",
        i,
        layer == null ? String(pose ?? i) : `${pose} / ${layer}`,
        i === selected,
      );
    });
    const legend = wings ? "Body / Wings" : layered ? "Pose / Layer" : "Frame";
    controls = `<div class="controls" data-preview-only>${playbackControls(buttons, false)}
      <div class="group frames"><small>${label(legend)}</small>${choices.join("")}</div></div>`;
  }

  const captions = [label("Original game"), label("Replacement")];
  const views = ["before", "after"].map(
    (side, i) =>
      `<figure style="--src:var(--${side})"><figcaption>${captions[i]}</figcaption>
      <div class="stage"><div class="sprite"></div></div>
      ${zoom > 1 ? '<div class="native"><div class="sprite"></div>1×</div>' : ""}
    </figure>`,
  );
  const markers = frames
    .map(({ boxes }, i) =>
      boxes
        .map(
          ([x, y, bw, bh]) =>
            `<i style="--index:${i};left:${(100 * x) / width}%;top:${(100 * y) / height}%;width:${(100 * bw) / width}%;height:${(100 * bh) / height}%"></i>`,
        )
        .join(""),
    )
    .join("");
  const sheets = [original, finished].map(
    (bytes, i) =>
      `<div><small>${captions[i]}</small><div class="atlas" style="--src:${texture(bytes)}">${markers}</div></div>`,
  );
  const fit = Array.from({ length: zoom - 1 }, (_, i) => {
    const scale = zoom - i;
    return `@container (width < ${2 * (w * scale + 22) + 12}px){.comparison>.pair{--zoom:${scale - 1}}${scale === 2 ? ".comparison .native{display:none}" : ""}}`;
  }).join("\n");
  const title = escape(name);
  const localized =
    name === input.itemName && input.itemNameZh
      ? ` data-label data-game-zh="${escape(input.itemNameZh)}"`
      : "";
  const dimensions = `${width} × ${height} px`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>
body.art-document{margin:0;background:#101827}
.comparison{${imageStyles()}${cells[selected]};--rate:1;--zoom:${zoom};--accent:#84ead4;--line:#354561;--muted:#b5c9e3;container-type:inline-size;display:grid;gap:12px;max-width:920px;margin:auto;padding:clamp(10px,3vw,21px);border-radius:10px;color:#eaf2fd;background:#101827;font:14px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
.comparison,.comparison *{box-sizing:border-box;min-width:0}
.comparison :is(h1,p,figure){margin:0}
.comparison h1{font-size:22px;line-height:1.4}
.comparison :is(header,.group,.bar){display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.comparison header,.comparison .bar{justify-content:space-between}
.comparison header>div>span,.comparison summary,.comparison figure:last-child figcaption{color:var(--accent)}
.comparison header small{font:12px ui-monospace,monospace}
.comparison small,.comparison .native,.comparison .tag{color:var(--muted);font-size:12px}
.comparison .tag{border-radius:6px;border:1px solid #344f6b;padding:4px 8px}
.comparison .controls{font-size:13px;display:grid;gap:6px}
.comparison .controls .frames{scrollbar-color:#577293 transparent;scrollbar-width:thin}
.comparison .controls .frames label{padding-inline:7px}
.comparison:has(.frames input:checked) .bar label:has([name=action]:checked){background:#19283e;color:#c5d6eb;border-color:var(--line)}
.comparison .frames small{flex:none}
.comparison .pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;text-align:center}
.comparison figure{background:#1b283e;padding:10px;border:1px solid var(--line);border-radius:8px}
.comparison figcaption{margin-bottom:8px;font-size:15px;font-weight:600}
.comparison .stage{display:grid;place-items:center;min-height:clamp(130px,30cqi,224px);border-radius:7px;background:repeating-conic-gradient(#35475e 0 25%,#30415a 0 50%) 0 0/20px 20px}
.comparison .sprite,.comparison .atlas{margin:auto;background:var(--src) center/100% 100% no-repeat;image-rendering:pixelated}
.comparison .sprite{width:min(100%,calc(var(--zoom) * ${w}px));aspect-ratio:${w}/${h}}
.comparison .native{--zoom:1;margin-top:10px}
.comparison .native .sprite{margin-bottom:4px}
.comparison details{border-top:1px solid var(--line);padding-top:10px}
.comparison summary{font-weight:600;cursor:pointer}
.comparison details .pair{margin-top:10px}
.comparison .atlas{position:relative;margin-top:8px;background-color:#2b3f5e;width:min(100%,${Math.min(width, (520 * width) / height)}px);aspect-ratio:${width}/${height}}
.comparison .atlas i{position:absolute;opacity:calc(1 - abs(var(--cell) - var(--index)));box-shadow:0 0 0 1.5px #ffe373,inset 0 0 0 1px #3e2808}
${fit}
${playbackStyles(rules)}
</style><body class="art-document"><div class="art-card comparison">
<header><div>${label(titles[type])}<h1${localized}>${title}</h1><small>${escape(key)}</small></div>
<span class="tag">${label("Offline simulation")} · ${label("Source sheet")} ${dimensions}</span></header>
${controls}<div class="pair">${views.join("")}</div>
${notes(input)}
<details><summary>${label("Complete sheets")} · ${dimensions}</summary><div class="pair">${sheets.join("")}</div></details>
<label>${label("What should change?")}<textarea name="feedback" rows="2"></textarea></label></div></body></html>`;
}
