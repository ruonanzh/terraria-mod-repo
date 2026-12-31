import type { State } from "../../.pi/lib/art-layout.ts";
import type { ItemScenes, ScenePair } from "../../.pi/lib/item-scenes.ts";
import type { ArtCrop } from "../../.pi/lib/static-art.ts";
import { readPngSize } from "../../.pi/lib/art-png.ts";

export interface ComparisonCard {
  name: string;
  key?: string;
  type: "animation" | "item" | "animated_item" | "food";
  original?: Buffer;
  finished: Buffer;
  cells: readonly ArtCrop[];
  states: State[];
  scenes?: ItemScenes | null;
  duration?: number;
}

const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const label = (text: string) => `<span data-label>${escape(text)}</span>`;
const speeds = [0.5, 1, 2];
const radio = (name: string, value: string | number, text: string, checked = false) =>
  `<label${name === "pose" && typeof value === "number" ? ` style="--index:${value}"` : ""}><input type="radio" name="${name}" value="${value}"${checked ? " checked" : ""}>${text}</label>`;

export { escape, label, radio };

export function cardImages() {
  // Reuse identical images across sides and frames.
  const sources = new Map<string, string>();
  function texture(bytes: Buffer) {
    const data = bytes.toString("base64");
    if (!sources.has(data)) sources.set(data, "--sheet-" + sources.size);
    return "var(" + sources.get(data) + ")";
  }
  const imageStyles = () => [...sources].map(([png, id]) => `${id}:url("data:image/png;base64,${png}");`).join("");
  return { texture, imageStyles };
}

export function playbackControls(controls: string[], autoplay = true) {
  return `<div class="bar" data-preview-only>
    <div class="group">${controls.join("")}</div>
    <div class="group">${radio("pose", "play", label("Play"), autoplay)}${radio("pose", "pause", label("Pause"))}</div>
    <div class="group">${speeds.map((s) => radio("speed", s, s + "×", s === 1)).join("")}</div>
  </div>`;
}

export function playbackStyles(rules: string[]) {
  return `.comparison .group label{cursor:pointer;background:#19283e;color:#c5d6eb;border-radius:6px;border:1px solid var(--line);padding:6px 10px;position:relative;text-align:center}
.comparison .group label:has(:checked){background:#183e41;border-color:var(--accent);color:var(--accent)}
.comparison .group label:focus-within{outline:2px solid #ffce65}
.comparison .group input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%;margin:0}
.comparison .frames{flex-wrap:nowrap;overflow:auto;padding:4px;scroll-padding-inline:7em}
.comparison .frames label{flex:none;font-variant-numeric:tabular-nums;box-shadow:inset 0 0 0 2px color-mix(in srgb,transparent min(100%,calc(abs(var(--cell) - var(--index))*100%)),#ffce65)}
.comparison .frames button{flex:none;position:sticky;z-index:1;background:#19283e;color:var(--accent);border-color:var(--line);padding:6px 10px}
.comparison .frames button:first-child{left:0}.comparison .frames button:last-child{right:0}
.comparison textarea{display:block;width:100%;margin-top:8px;padding:10px;resize:vertical;background:#172339;color:inherit;border:1px solid var(--line);border-radius:8px;font:inherit}
${rules.join("\n")}
.comparison:has([name=speed][value="0.5"]:checked){--rate:2}
.comparison:has([name=speed][value="2"]:checked){--rate:0.5}
.comparison:has([name=pose][value=pause]:checked){animation-play-state:paused}`;
}

export function renderComparisonCard(input: ComparisonCard): string {
  const { name, key, type, original, finished, cells, states, scenes, duration } = input;
  const { width, height } = readPngSize(finished);
  const [, , w, h] = cells[0];
  const n = cells.length;
  const animated = n > 1 && (type === "animation" || type === "animated_item");
  const zoom = Math.max(1, Math.min(8, Math.floor(280 / w), Math.floor(185 / h)));
  const step = n > 1 ? cells[1][1] - cells[0][1] : h;
  const dimensions = [...new Set(cells.map(([, , cw, ch]) => `${cw} × ${ch}`))];
  const sides = original ? (["original", "finished"] as const) : (["finished"] as const);
  const sheets = { original: original ?? finished, finished };
  const { texture, imageStyles } = cardImages();
  function pair(render: (side: "original" | "finished") => string) {
    return `<div class="pair">${sides.map(render).join("")}</div>`;
  }
  // Keep both columns at the same integer scale in a narrow editor.
  const fit = Array.from({ length: zoom - 1 }, (_, i) => {
    const scale = zoom - i;
    const needed = sides.length * (scale * w + 26) + (sides.length - 1) * 12;
    return `@container (width < ${needed}px){.comparison>*{--zoom:${scale - 1}}}`;
  }).join("\n");
  // A single animation clock controls the sprite or both game scenes.
  const frame = (i: number) =>
    `--cell:${i};--x:${cells[i][0]};--y:${cells[i][1]};--cell-h:${cells[i][3]}`;
  const actions = states.length ? states : [{ name: "Animation", frames: cells.map((_, i) => i) }];
  const controls: string[] = [],
    rules: string[] = [],
    timing: string[] = [];
  const names: Record<string, string> = {
    inventory: "Inventory",
    world: "World",
    held: "Held",
    plate: "Plated",
    samples: "Animation",
  };
  if (animated) {
    for (const [i, action] of actions.entries()) {
      const { frames, threshold, counterStep = 1, fps } = action;
      const rate = threshold ? 60 / Math.ceil(threshold / counterStep) : (fps ?? 10);
      const seconds = threshold || fps ? frames.length / rate : (duration ?? frames.length / rate);
      const steps = frames.map((index, j) => `${(100 * j) / frames.length}%{${frame(index)}}`).join("");
      const selected = `.comparison:has([name=action][value="${i}"]:checked)`;
      rules.push(`@keyframes comparison-${i}{${steps}100%{${frame(frames[0])}}}
        ${selected}{animation:comparison-${i} calc(${seconds}s * var(--rate)) steps(1,end) infinite}`);
      const title = Object.hasOwn(names, action.name)
        ? label(names[action.name])
        : states.length
          ? escape(action.name)
          : label("Animation");
      controls.push(radio("action", i, title, !i));
      for (const speed of speeds) {
        const id = i + "-" + speed;
        rules.push(
          `${selected}:has([name=speed][value="${speed}"]:checked) [data-time="${id}"]{display:inline}`,
        );
        timing.push(
          `<span data-time="${id}">${+((frames.length * speed) / seconds).toFixed(2)} FPS · ${+(seconds / speed).toFixed(3)} s</span>`,
        );
      }
    }
  }
  const actionsBar = animated ? playbackControls(controls) : "";
  const frames = animated ? cells.map((_, i) => {
    rules.push(`.comparison:has([name=pose][value="${i}"]:checked){animation:none;${frame(i)}}`);
    return radio("pose", i, String(i), false);
  }).join("") : "";

  const captions = pair(side => `<h2>${label(side === "original" ? "Original" : "Finished")}</h2>`);
  function sprites(i?: number) {
    const cell = i === undefined ? "" : frame(i);
    return pair(side => `<div class="stage" style="--src:${texture(sheets[side])};${cell}"><div class="sprite"></div></div>`);
  }

  function row(title: string, scene?: ScenePair) {
    if (!scene) return "";
    const scale = scene === scenes?.slot ? 3 : 2;
    const { width: sw, height: sh } = readPngSize(scene.finished);
    return `<h3>${label(title)}</h3>${pair((side) => {
      const strip = animated && scene.strip;
      return `<div class="scene${strip ? " strip" : ""}" style="--src:${texture((strip || scene)[side])};width:${sw * scale}px;aspect-ratio:${sw}/${sh}"></div>`;
    })}`;
  }
  // If the stage is missing, keep the source poses visible without extra controls.
  const food = type === "food";
  const useScenes = scenes && (!food || (scenes.right && scenes.plate));
  const previews = useScenes
    ? row("Inventory slot", scenes.slot) + (food
        ? row("Held", scenes.right) + row("Food platter", scenes.plate)
        : row("World drop", scenes.world))
    : food
      ? ["Inventory and world", "Held", "Plated"].map((title, i) =>
          `<h3>${label(title)}</h3>${sprites(i)}`).join("")
      : sprites();
  const warning = !useScenes && type !== "animation"
    ? label("Game textures unavailable.")
    : scenes?.clipped ? label("Some pixels fall outside the preview. Check the item in Terraria.") : "";
  const images = imageStyles();
  const title = escape(name);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>
body.art-document{margin:0;background:#101725}
.comparison{${images}${frame(0)};--rate:1;--accent:#88ebcb;--line:#334764;--muted:#a4b7ce;--panel:#19283e;max-width:980px;margin:auto;padding:clamp(12px,3vw,24px);font:14px/1.5 system-ui,sans-serif;color:#eff6ff;background:#101725;overflow-wrap:anywhere;display:grid;gap:16px}
.comparison,.comparison *{box-sizing:border-box;min-width:0}
.comparison{container-type:inline-size;--zoom:${zoom}}
.comparison .stats .zoom:after{counter-reset:level var(--zoom);content:counter(level) "×"}
${fit}
.comparison :is(h1,h2,h3,p){margin:0;line-height:1.35}
.comparison h1{font-size:23px}.comparison h2{font-size:16px}.comparison h3{font-size:14px;margin:10px 0}
.comparison small,.comparison h3,.comparison p{color:var(--muted)}
.comparison .stats,.comparison .group,.comparison .bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.comparison .stats,.comparison .bar{gap:12px;justify-content:space-between}
.comparison .stats{color:#bbcee4;font-variant-numeric:tabular-nums}
.comparison [data-time]{display:none;color:var(--accent)}
.comparison .pair{display:grid;grid-template-columns:repeat(${sides.length},minmax(0,1fr));gap:12px;text-align:center}
.comparison section{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px;text-align:center}
.comparison .pair h2:last-child{color:var(--accent)}
.comparison .stage{margin-top:10px;display:grid;place-items:center;min-height:198px;overflow:auto;background:repeating-conic-gradient(#324562 0 25%,#2c3d59 0 50%) 0 0/24px 24px;border-radius:6px}
.comparison :is(.sprite,.scene){background:var(--src) no-repeat;image-rendering:pixelated;max-width:100%}
.comparison .sprite{width:calc(var(--zoom)*${w}px);height:calc(var(--cell-h)*var(--zoom)*1px);max-width:none;flex:none;background-size:calc(var(--zoom)*${width}px) calc(var(--zoom)*${height}px);background-position:calc(-1px * var(--x) * var(--zoom)) calc(-1px * var(--y) * var(--zoom))}
.comparison .scene{margin:auto;background-size:100% 100%}
.comparison .strip{background-size:100% ${n * 100}%;background-position:0 calc(var(--cell)*${100 / Math.max(1, n - 1)}%)}
.comparison .scenes h3{margin:12px 0 6px}
.comparison .scenes>span{display:block;color:var(--muted);margin-top:8px}
${playbackStyles(rules)}
</style><body class="art-document"><div class="art-card comparison">
<header><h1>${title}</h1>${key ? `<small>${escape(key)}</small>` : ""}</header>
<div class="stats"><span>${label("Frame size")} · ${dimensions.join(" / ")} px${useScenes ? "" : ' · <span class="zoom"></span>'}</span>
${n > 1 ? `<span>${label("Frames")} · ${n} · ${dimensions.length > 1 ? label("Row stride") + " · " + step : label("Gap") + " · " + Math.max(0, step - h)} px</span>` : ""}
${animated ? `<span>${label("Preview speed")} · ${timing.join("")}</span>` : ""}</div>
${actionsBar}<section class="scenes">${captions}${previews}${warning}</section>
${frames ? `<div class="group frames" data-preview-only>${frames}</div>` : ""}
<p>${label("Offline simulation. Appearance in Terraria may differ.")}</p>
<label>${label("What should change?")}<textarea name="feedback" rows="4"></textarea></label></div></body></html>`;
}
