import type {
  ExtensionAPI,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { ItemBinding } from "./tml-diagnostics.ts";
import type { ArtParams } from "./static-art-tool.ts";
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
  extracted: Map<string, string>;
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

// Match the texture belonging to a ModItem, never a sibling buff or an unused PNG.
function usedCards(
  build: Awaited<ReturnType<typeof verified>>,
  cards: Candidate[],
  extracted: Map<string, string>,
) {
  const { root, list, name } = build;
  const used = new Map<Candidate, string[]>();
  function match(file: string, binding?: ItemBinding, vanilla?: string) {
    const digest = vanilla
      ? extracted.get(vanilla)
      : list.includes(file)
        ? sha(join(root, file))
        : undefined;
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
  if (build.kind === "pack") {
    for (const file of list)
      if (/^Content\/Images\/Item_\d+\.png$/.test(file)) match(file);
  } else {
    for (const binding of (build.itemBindings ?? []) as ItemBinding[]) {
      if (binding.key.startsWith("Terraria/"))
        match("", binding, binding.key.slice(9));
      else if (binding.key.startsWith(name + "/"))
        match(binding.key.slice(name.length + 1) + ".png", binding);
    }
  }
  return used;
}

function registerItems(pi: ExtensionAPI) {
  const sessions = new Map<string, Session>();
  function state(ctx: ExtensionContext) {
    const id = ctx.sessionManager.getSessionId();
    let s = sessions.get(id);
    if (!s) {
      s = { cards: new Map(), extracted: new Map() };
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
  pi.on?.("tool_result", (e, ctx) => {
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
          state(ctx).extracted.set(item.key, item.sha256);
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
      const current = cards.filter((c) => {
        try {
          return fingerprint(ctx.cwd, c.links).every(
            (h, i) => h === c.hashes[i],
          );
        } catch {
          return false;
        }
      });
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
          const url = markdownPath(path);
          if (included(path, i) || (i === 2 && linked)) return;
          lines.add(
            ["![Item preview]", "[Art Card]", "[Finished PNG]"][i] +
              "(" +
              url +
              ")",
          );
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
  return (ctx: ExtensionContext, p: ArtParams, d: Record<string, unknown>) => {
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
  };
}
