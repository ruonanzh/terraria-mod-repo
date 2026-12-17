import type {
  ExtensionAPI,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { ItemBinding } from "./tml-diagnostics.ts";
import { runStaticArtTool, type ArtParams } from "./static-art-tool.ts";
import { readPngSize } from "./art-png.ts";
import { runArtSheet } from "./art-sheet.ts";
import type { ItemAnimation } from "./item-animation.ts";
import { sha, verified, project } from "./mod-artifacts.ts";
import {
  checkedPath,
  findBoundMod,
  readRequired,
  readArtReference,
  portablePath,
} from "./art-tool-files.ts";

const cardName = "design-card.modpage.html";

export function markdownPath(path: string) {
  return path
    .split("/")
    .map((part) =>
      encodeURIComponent(part).replaceAll("(", "%28").replaceAll(")", "%29"),
    )
    .join("/");
}

export function registerIconChatDelivery(pi: ExtensionAPI) {
  const track = registerItems(pi);
  const pending = new Map<string, Set<string>>();
  pi.on?.("session_shutdown", (_event, ctx) => {
    pending.delete(ctx.sessionManager.getSessionId());
  });
  pi.on?.("turn_end", async (_event, ctx) => {
    const session = ctx.sessionManager.getSessionId();
    const paths = pending.get(session);
    if (!paths) return;
    for (const png of paths) {
      const card = png.slice(0, png.lastIndexOf("/") + 1) + cardName;
      let bytes: Buffer;
      try {
        if (!checkedPath(ctx.cwd, join(ctx.cwd, png), "file")) {
          paths.delete(png);
          continue;
        }
        if (!checkedPath(ctx.cwd, join(ctx.cwd, card), "file")) continue;
        bytes = await readFile(join(ctx.cwd, card));
      } catch {
        // A preview can be removed or replaced between tool calls.
        paths.delete(png);
        continue;
      }
      if (pending.get(session) !== paths || !paths.has(png)) continue;
      // The renderer writes the title and language before any embedded PNGs.
      const header = bytes.toString("utf8", 0, 8192);
      const title = header.match(/<title>([^<]+)<\/title>/i)?.[1];
      if (!title) continue;
      const label = title
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&quot;", '"')
        .replaceAll("&amp;", "&")
        .replace(/\s+/g, " ")
        .replace(/[\\\[\]<>*_!`]/g, "\\$&");
      const cardLabel = `Open ${label} design card`;
      // Match Pi Desktop's editor revision for UTF-8 files.
      const revision = createHash("sha256")
        .update(bytes)
        .digest("hex")
        .slice(0, 32);
      pi.sendMessage(
        {
          customType: "pi-desktop-editor-saved",
          display: false,
          details: { path: card, revision },
          content: `Copy the following two Markdown lines into the text of your next assistant message, before its tool calls. Then continue with any remaining requested icons.\n\n![${label}](${markdownPath(png)})\n\n[${cardLabel}](${markdownPath(card)})`,
        },
        { triggerTurn: false },
      );
      paths.delete(png);
    }
    if (pending.get(session) === paths && !paths.size) pending.delete(session);
  });
  return (
    ctx: ExtensionContext,
    png: string,
    p: ArtParams,
    details: Record<string, unknown>,
  ) => {
    if (p.type === "item_sheet" || p.itemPreview !== undefined) {
      if (typeof pi.on === "function" && details.ok) track(ctx, p, details);
      return;
    }
    if (
      !pi.on ||
      checkedPath(ctx.cwd, join(ctx.cwd, dirname(png), cardName), "file")
    )
      return;
    const session = ctx.sessionManager.getSessionId();
    const paths = pending.get(session) ?? new Set<string>();
    paths.add(png);
    pending.set(session, paths);
  };
}

type Candidate = {
  links: string[];
  hashes: string[];
  animation?: ItemAnimation;
  source?: string;
  food: boolean;
};
type Session = {
  cards: Map<string, Candidate>;
  extracted: Map<string, { png: string; sha256: string }>;
  reviewed?: string;
  originals: Map<string, string>;
  validated?: string;
  mod?: string;
};

function fingerprint(root: string, links: string[]) {
  return links.map((path) =>
    createHash("sha256")
      .update(readRequired(root, join(root, path)))
      .digest("hex"),
  );
}

function currentCards(root: string, cards: Candidate[]) {
  return cards.filter((c) => {
    try {
      return fingerprint(root, c.links).every((h, i) => h === c.hashes[i]);
    } catch {
      return false;
    }
  });
}

function itemLink(path: string, index: number) {
  const label = ["![Item preview]", "[Art Card]", "[Finished PNG]"][index];
  return label + "(" + markdownPath(path) + ")";
}

// Match the texture belonging to a ModItem, never a sibling buff or an unused PNG.
type Build = Awaited<ReturnType<typeof verified>>;
function itemTextures(build: Build) {
  const textures: { file: string; binding?: ItemBinding; vanilla?: string }[] =
    [];
  if (build.kind === "pack") {
    for (const file of build.list)
      if (/^Content\/Images\/Item_\d+\.png$/.test(file))
        textures.push({ file });
  } else {
    for (const binding of (build.itemBindings ?? []) as ItemBinding[]) {
      if (binding.key.startsWith("Terraria/"))
        textures.push({ file: "", binding, vanilla: binding.key.slice(9) });
      else if (binding.key.startsWith(build.name + "/")) {
        const file = binding.key.slice(build.name.length + 1) + ".png";
        if (build.list.includes(file)) textures.push({ file, binding });
      }
    }
  }
  return textures;
}

function usedCards(
  build: Build,
  cards: Candidate[],
  extracted: Session["extracted"],
) {
  const used = new Map<Candidate, string[]>();
  for (const { file, binding, vanilla } of itemTextures(build)) {
    const digest = vanilla
      ? extracted.get(vanilla)?.sha256
      : sha(join(build.root, file));
    const candidate = cards.find((c) => {
      if (c.hashes[2] !== digest) return false;
      if (!binding) return !c.animation;
      switch (binding.kind) {
        case "food":
          return c.food;
        case "static":
          return !c.animation && !c.food;
        case "animation":
          return (
            c.animation?.ticksPerFrame === binding.ticksPerFrame &&
            c.animation?.frames === binding.frames &&
            c.animation?.world === binding.world
          );
      }
    });
    if (candidate) used.set(candidate, [...(used.get(candidate) ?? []), file]);
  }
  return used;
}

// Local edits and script-created PNGs may have no card until their binding is known.
async function reviewBoundItems(
  ctx: ExtensionContext,
  s: Session,
  mod: string,
) {
  if (findBoundMod(ctx, ctx.cwd, {}) !== mod) return;
  const build = await verified(mod);
  if (s.reviewed === build.inputHash && s.mod === mod) return build;
  const modDir = portablePath(ctx.cwd, mod);
  if (s.mod !== mod) s.cards.clear();
  s.mod = mod;
  for (const { file, binding, vanilla } of itemTextures(build)) {
    const source = vanilla
      ? s.extracted.get(vanilla)?.png
      : portablePath(ctx.cwd, join(build.root, file));
    if (!source) continue;
    try {
      const bytes = readArtReference(ctx.cwd, mod, source);
      const digest = createHash("sha256").update(bytes).digest("hex");
      if (vanilla && digest !== s.extracted.get(vanilla)?.sha256) continue;
      if ([...s.cards.values()].some((c) => c.hashes[2] === digest)) continue;
      const original = s.originals.get(digest);
      let reference = source;
      if (original && checkedPath(ctx.cwd, join(ctx.cwd, original), "file")) {
        const a = readPngSize(bytes);
        const b = readPngSize(readArtReference(ctx.cwd, mod, original));
        if (a.width === b.width && a.height === b.height) reference = original;
      }
      const base = { action: "check", modDir, reference, source };
      const food = binding?.kind === "food";
      const result =
        binding?.kind === "animation"
          ? await runArtSheet(
              {
                ...base,
                type: "item_sheet",
                frames: binding.frames,
                duration: (binding.frames * binding.ticksPerFrame) / 60,
                world: binding.world,
              },
              ctx,
            )
          : food
            ? await runArtSheet(
                { ...base, type: "item_sheet", sheet: { template: "food" } },
                ctx,
              )
            : await runStaticArtTool(
                { ...base, type: "static", itemPreview: {} },
                ctx,
              );
      const d: Record<string, unknown> = result;
      if (!d.ok || typeof d.card !== "string" || typeof d.preview !== "string")
        continue;
      const png = vanilla ? (d.output ?? d.path) : source;
      if (typeof png !== "string") continue;
      const links = [d.preview, d.card, png];
      const hashes = fingerprint(ctx.cwd, links);
      if (hashes[2] !== digest) continue;
      s.cards.set(d.card, {
        links,
        hashes,
        source,
        food,
        animation: d.animation as ItemAnimation | undefined,
      });
    } catch {
      // An unavailable preview must not invalidate a successful build.
    }
  }
  s.reviewed = build.inputHash;
  return build;
}

function registerItems(pi: ExtensionAPI) {
  const sessions = new Map<string, Session>();
  function state(ctx: ExtensionContext) {
    const id = ctx.sessionManager.getSessionId();
    let s = sessions.get(id);
    if (!s) {
      s = { cards: new Map(), extracted: new Map(), originals: new Map() };
      sessions.set(id, s);
    }
    return s;
  }
  pi.on?.("session_shutdown", (_e, ctx) => {
    sessions.delete(ctx.sessionManager.getSessionId());
  });
  pi.on?.("agent_settled", (e, ctx) => {
    if (e.aborted) sessions.delete(ctx.sessionManager.getSessionId());
  });
  pi.on?.("agent_start", (_e, ctx) => {
    state(ctx).validated = undefined;
  });
  pi.on?.("tool_result", async (e, ctx) => {
    if (
      !e.isError &&
      (e.toolName === "process_2d_asset" || e.toolName === "generate_2d_asset")
    ) {
      const art = e.details as Record<string, unknown> | undefined;
      if (!art?.ok) return;
      if (typeof art.path === "string" && typeof art.reference === "string") {
        const [digest] = fingerprint(ctx.cwd, [art.path]);
        state(ctx).originals.set(digest, art.reference);
      }
      if (e.toolName === "process_2d_asset" && art.animation) {
        track(ctx, { action: "animate" }, art);
      }
      return;
    }
    if (e.toolName === "find_game_asset" && !e.isError) {
      const items = (
        e.details as {
          items?: {
            source: string;
            key: string;
            png: string;
            sha256: string;
          }[];
        }
      )?.items;
      for (const item of items ?? [])
        if (
          item.source === "vanilla" &&
          item.png &&
          /^Images\/Item_\d+$/.test(item.key) &&
          item.sha256
        )
          state(ctx).extracted.set(item.key, item);
    }
    if (e.toolName !== "validate_mod") return;
    const s = state(ctx);
    s.validated = undefined;
    if (
      !e.isError &&
      (e.details as { ok?: boolean })?.ok &&
      typeof e.input.modDir === "string"
    ) {
      try {
        s.validated = project(ctx.cwd, e.input.modDir);
        const build = await reviewBoundItems(ctx, s, s.validated);
        if (!build || !s.cards.size) return;
        const candidates = currentCards(
          ctx.cwd,
          [...s.cards.values()].reverse(),
        );
        const matched = usedCards(build, candidates, s.extracted);
        const links = [...matched.keys()].flatMap((card) =>
          card.links.map(itemLink),
        );
        if (links.length) {
          return {
            content: [
              ...e.content,
              { type: "text" as const, text: links.join("\n\n") },
            ],
          };
        }
      } catch {
        return;
      }
    }
  });
  pi.on?.("agent_before_settle", async (e, ctx) => {
    const s = state(ctx);
    if (e.continue) return;
    const mod = s.validated;
    s.validated = undefined;
    if (e.outcome !== "completed") {
      s.cards.clear();
      return;
    }
    if (!mod || mod !== s.mod || !s.cards.size) return;
    const final = e.context.contextMessages.at(-1);
    if (final?.role !== "assistant") return;
    const text = final.content
      .map((c) => (c.type === "text" ? c.text : ""))
      .join("\n");
    const links = new Set(
      [
        ...text.matchAll(
          /(!?)\[[^\]\n]*\]\(\s*<?([^\n]+?\.(?:png|html))>?\s*\)/gi,
        ),
      ].map((m) => m[1] + m[2]),
    );
    const included = (path: string, i: number) =>
      links.has((i === 0 ? "!" : "") + markdownPath(path)) ||
      links.has((i === 0 ? "!" : "") + path);
    const cards = [...s.cards.values()]
      .reverse()
      .sort(
        (a, b) =>
          Number(b.links.some(included)) - Number(a.links.some(included)),
      );
    s.cards.clear();
    try {
      if (findBoundMod(ctx, ctx.cwd, {}) !== mod) return;
      const build = await verified(mod);
      const lines = new Set<string>();
      const current = currentCards(ctx.cwd, cards);
      for (const [c, files] of usedCards(build, current, s.extracted)) {
        let linked = files.some(
          (file) =>
            file &&
            [ctx.cwd, mod].some((root) =>
              included(portablePath(root, join(build.root, file)), 2),
            ),
        );

        if (!linked && c.source && included(c.source, 2)) {
          try {
            linked =
              createHash("sha256")
                .update(readArtReference(ctx.cwd, mod, c.source))
                .digest("hex") === c.hashes[2];
          } catch {
            // A deleted or moved source does not replace the finished PNG.
          }
        }
        c.links.forEach((path, i) => {
          if (included(path, i) || (i === 2 && linked)) return;
          lines.add(itemLink(path, i));
        });
      }
      if (lines.size)
        return {
          entries: [
            {
              type: "custom_message",
              customType: "Art Card",
              display: true,
              content: [...lines].join("\n\n"),
            },
          ],
        };
    } catch {
      // A superseded validation or deleted proposal is no longer safe to display.
    }
  });
  function track(
    ctx: ExtensionContext,
    p: Partial<ArtParams>,
    d: Record<string, unknown>,
  ) {
    const output = d.output ?? d.path;
    if (
      typeof output !== "string" ||
      typeof d.card !== "string" ||
      typeof d.preview !== "string"
    )
      return;
    const s = state(ctx),
      mod = findBoundMod(ctx, ctx.cwd, p);
    if (s.mod !== mod) {
      s.cards.clear();
      s.mod = mod;
    }
    const links = [d.preview, d.card, output];
    const hashes = fingerprint(ctx.cwd, links);
    s.cards.set(d.card, {
      links,
      hashes,
      food: (p.sheet as { template?: string })?.template === "food",
      animation: d.animation as ItemAnimation | undefined,
      source: p.action === "check" ? p.source : undefined,
    });
  }
  return track;
}
