import { truncate } from "./tool-output.ts";

export function inspectPage(
  offset: number,
  count: number,
  hasMore: boolean,
  render: (shown: number, capped: boolean, compact?: boolean) => string,
  prefix = "PASS: ",
  maxLines = 200,
): string {
  const footer = (shown: number) =>
    hasMore || shown < count ? `\nNext page: offset=${offset + shown}.` : "";
  const page = (shown: number) =>
    render(shown, hasMore || shown < count) + footer(shown);
  const fits = (text: string) =>
    Buffer.byteLength(prefix + text) <= 48000 &&
    (maxLines === Infinity || (prefix + text).split("\n").length <= maxLines);

  const full = page(count);
  if (fits(full)) return full;

  // The final page can fit only because it does not need a footer.
  let low = 1;
  let high = count - 1;
  let best: string | undefined;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const candidate = page(mid);
    if (fits(candidate)) {
      best = candidate;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  if (best !== undefined) return best;

  const shown = Math.min(1, count);
  const tail = footer(shown);
  const compact = render(shown, hasMore || shown < count, true);
  if (fits(compact + tail)) return compact + tail;

  // Reserve one line and 48 bytes for truncate's own notice.
  const extra = prefix + tail;
  const lines = maxLines - extra.split("\n").length;
  const bytes = 48000 - Buffer.byteLength(extra) - 48;
  const byLine = truncate(compact, lines, Infinity);
  if (fits(byLine + tail)) return byLine + tail;
  return truncate(compact, Infinity, bytes) + tail;
}
