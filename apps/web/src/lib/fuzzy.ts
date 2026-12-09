/**
 * Small fuzzy matcher for the command palette. Every query character must appear in order.
 * Scores favour matches at word starts and consecutive runs. Returns null for no match.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.trim().toLowerCase();
  if (q === '') return 0;
  const t = text.toLowerCase();

  let score = 0;
  let ti = 0;
  let prevMatch = -2;
  for (const ch of q) {
    if (ch === ' ') continue;
    const found = t.indexOf(ch, ti);
    if (found === -1) return null;
    const atWordStart = found === 0 || t[found - 1] === ' ';
    score += 1;
    if (atWordStart) score += 3;
    if (found === prevMatch + 1) score += 2;
    score -= Math.min(found - ti, 5) * 0.1;
    prevMatch = found;
    ti = found + 1;
  }
  return score;
}

export function fuzzyFilter<T>(items: readonly T[], query: string, text: (item: T) => string): T[] {
  return items
    .map((item, index) => ({ item, index, score: fuzzyScore(query, text(item)) }))
    .filter((x): x is { item: T; index: number; score: number } => x.score !== null)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((x) => x.item);
}
