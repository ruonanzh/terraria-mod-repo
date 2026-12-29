import { basename } from "node:path";

export function matchesAssetType(key: string, type: string) {
  const file = basename(key).toLowerCase();
  const prefix = type.trim().toLowerCase();
  // Inventory_Back9 and Item_9 use different separators.
  return (
    file.startsWith(prefix + "_") ||
    file === prefix ||
    file.replace(/\d+$/, "") === prefix
  );
}

// Adapted from victoria3-mod-repo 852ecb8, distanceWithin.
function distanceWithin(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let cur = new Array<number>(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    [prev, cur] = [cur, prev];
  }
  return prev[b.length];
}

function words(name: string) {
  return (
    name
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

function wordScore(term: string, word: string) {
  if (term === word) return 100;
  if (/\p{Script=Han}/u.test(term)) {
    if (word.includes(term)) return 95;
    return Array.from(term).some((ch) => word.includes(ch)) ? 20 : 0;
  }
  if (term === word + "s" || word === term + "s" || word === term + "ed")
    return 90;
  if (word.startsWith(term)) return 80;
  if (term.length >= 4 && word.endsWith(term)) return 60;

  // Keep spelling guesses below any actual word match.
  let prefix = 0;
  while (prefix < term.length && term[prefix] === word[prefix]) prefix++;
  return Math.min(prefix, 5) * 4 + (3 - distanceWithin(term, word, 2));
}

// Adapt pi-desktop dc723da file-fuzzy's score/sort/limit to localized names.
export function searchAssets<T extends { key: string }>(
  rows: T[],
  aliases: Record<string, string[]>,
  query: string,
  type?: string,
) {
  const q = query.trim().toLowerCase().replaceAll("\\", "/");
  const terms = words(query);
  const numeric = /^\d+$/.test(q);
  const literal = /[/_]/.test(q) || !terms.length;
  const scored = [];
  for (const row of rows) {
    const key = row.key.toLowerCase();
    const file = basename(key);
    if (type && !matchesAssetType(key, type)) continue;
    let score = 0;
    let matched: string | undefined;
    if (numeric) {
      if (!key.endsWith("_" + q)) continue;
      score = file === "item_" + q ? 2 : 1;
    } else if (key === q || file === q) {
      score = 200;
    } else if (literal) {
      if (q && !(/[/_]$/.test(q) && (key.startsWith(q) || file.startsWith(q))))
        continue;
    } else {
      const names = aliases[row.key] ?? [];
      if (file.startsWith(q + "_")) score = 110;
      else if (file.startsWith(q)) score = 50;
      else if (!names.length) continue;
      for (const name of names) {
        if (!name) continue;
        if (name.toLowerCase() === q) {
          score = 200;
          matched = name;
          break;
        }
        const parts = words(name);
        let sum = 0;
        for (const term of terms) {
          let best = 0;
          for (const part of parts)
            best = Math.max(best, wordScore(term, part));
          sum += best;
        }
        if (sum / terms.length > score) {
          score = sum / terms.length;
          matched = name;
        }
      }
    }
    // Keep a direct icon or character ahead of its equally named related sheets.
    const direct = /^Images\/(Item|NPC|Projectile)_\d+$/.test(row.key);
    scored.push({ row, score, matched, direct });
  }
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      Number(b.direct) - Number(a.direct) ||
      a.row.key.localeCompare(b.row.key),
  );
  // Normalize only after ranking. Numeric IDs use the raw score to prefer items.
  return scored.slice(0, 10).map(({ row, score, matched }) => {
    // A shared furniture sheet can be associated with hundreds of item names.
    const names = aliases[row.key]?.slice(0, 5);
    if (matched && names && !names.includes(matched)) names.push(matched);
    return {
      ...row,
      names,
      score: numeric || score === 200 ? 100 : Math.min(99, Math.round(score)),
    };
  });
}
