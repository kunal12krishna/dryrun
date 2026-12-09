import { COMPLEXITY_CLASSES, type ComplexityClass } from '@dryrun/core';

/** Candidate growth models (spec §6.2). n! is a budget tier only; nothing measurable fits it. */
export const CANDIDATES: ComplexityClass[] = COMPLEXITY_CLASSES.filter((c) => c !== 'n!');

const log2 = (n: number) => Math.log2(Math.max(n, 2));

export function growth(c: ComplexityClass, n: number): number {
  switch (c) {
    case '1':
      return 1;
    case 'log n':
      return log2(n);
    case 'n':
      return n;
    case 'n log n':
      return n * log2(n);
    case 'n log^2 n':
      return n * log2(n) ** 2;
    case 'n^2':
      return n * n;
    case 'n^2 log n':
      return n * n * log2(n);
    case 'n^3':
      return n ** 3;
    case '2^n':
      return 2 ** Math.min(n, 1000);
    case 'n!': {
      let f = 1;
      for (let i = 2; i <= Math.min(n, 170); i++) f *= i;
      return f;
    }
  }
}

export interface Point {
  n: number;
  /** Seconds per call, or an operation count. */
  y: number;
}

export interface ModelFit {
  cls: ComplexityClass;
  /** y ≈ c·f(n) + d */
  c: number;
  d: number;
  /** For the exponential class: the fitted base b in y ≈ c·bⁿ + d (2 for 2ⁿ, ~1.62 for naive Fibonacci). */
  base?: number;
  /** Weighted residual sum of squares, in relative-error terms. */
  rss: number;
  aicc: number;
  /** Akaike weight: relative likelihood among the candidates, 0..1. */
  weight: number;
}

export interface FitResult {
  /** All valid fits, best first. */
  fits: ModelFit[];
  best: ModelFit;
  runnerUp?: ModelFit;
  /** Neighbouring classes too close to rule out (best included), slowest-growing first. */
  tieGroup: ComplexityClass[];
  confidence: number;
  inconclusive: boolean;
  /** Why the result is inconclusive, in words for the UI. */
  reason?: string;
}

/**
 * Weighted least squares of y = c·f + d with weights 1/y² (so a 10% miss counts the same at
 * every size), with c > 0 and d ≥ 0. Returns null if no positive c fits.
 */
export interface FitOptions {
  /** Emphasise large n, where asymptotic growth shows, over small n, where overheads dominate. */
  sizeWeight?: 'none' | 'log' | 'log2';
  /** Extra AICc cost for classes rare in DSA (n log² n, n² log n): evidence must be stronger. */
  rarePenalty?: number;
  /**
   * Relative measurement-error floor. Wall-clock timings drift systematically (allocation,
   * caches), so misfits below this size aren't evidence. 0 for deterministic op counts.
   */
  errorFloor?: number;
}

const RARE: ComplexityClass[] = ['n log^2 n', 'n^2 log n'];

function fitOne(
  points: Point[],
  cls: ComplexityClass,
  base = 2,
  options: FitOptions = {},
): { c: number; d: number; rss: number; k: number } | null {
  const f = points.map((p) => (cls === '2^n' ? base ** Math.min(p.n, 1000) : growth(cls, p.n)));
  if (f.some((v) => !Number.isFinite(v))) return null;
  const sizeWeight = (n: number) =>
    options.sizeWeight === 'log'
      ? Math.log2(Math.max(n, 2))
      : options.sizeWeight === 'log2'
        ? Math.log2(Math.max(n, 2)) ** 2
        : 1;
  const w = points.map((p) => sizeWeight(p.n) / Math.max(p.y, Number.MIN_VALUE) ** 2);
  const rssOf = (c: number, d: number) =>
    points.reduce((s, p, i) => s + (w[i] ?? 0) * (p.y - c * (f[i] ?? 0) - d) ** 2, 0);

  if (cls === '1') {
    // y = d: weighted mean.
    const sw = w.reduce((a, b) => a + b, 0);
    const d = points.reduce((s, p, i) => s + (w[i] ?? 0) * p.y, 0) / sw;
    return { c: 0, d, rss: rssOf(0, d), k: 1 };
  }

  let Sw = 0,
    Sf = 0,
    Sy = 0,
    Sff = 0,
    Sfy = 0;
  points.forEach((p, i) => {
    const wi = w[i] ?? 0;
    const fi = f[i] ?? 0;
    Sw += wi;
    Sf += wi * fi;
    Sy += wi * p.y;
    Sff += wi * fi * fi;
    Sfy += wi * fi * p.y;
  });
  const det = Sw * Sff - Sf * Sf;
  let c = det !== 0 ? (Sw * Sfy - Sf * Sy) / det : 0;
  let d = det !== 0 ? (Sff * Sy - Sf * Sfy) / det : 0;
  if (d < 0 || !Number.isFinite(d)) {
    // No negative overhead: refit through the origin.
    d = 0;
    c = Sfy / Sff;
  }
  if (!(c > 0) || !Number.isFinite(c)) return null;
  return { c, d, rss: rssOf(c, d), k: 2 };
}

const TIE_RATIO = 0.25;

/**
 * Chosen on the Python validation suite (ADR 006). Timing gets a 5% error floor because
 * wall-clock drift is systematic; operation counts are exact, so they get none.
 */
export const DEFAULT_FIT: FitOptions = { sizeWeight: 'log2', rarePenalty: 4, errorFloor: 0 };
export const TIME_FIT: FitOptions = { ...DEFAULT_FIT, errorFloor: 0.05 };

export function fitComplexity(
  points: Point[],
  candidates: ComplexityClass[] = CANDIDATES,
  options: FitOptions = DEFAULT_FIT,
): FitResult {
  const m = points.length;
  const raw: Omit<ModelFit, 'weight'>[] = [];
  for (const cls of candidates) {
    // 2^n only makes sense on small n; beyond ~60 it's meaningless as a fit.
    if (cls === '2^n' && points.some((p) => p.n > 60)) continue;
    let r = fitOne(points, cls, 2, options);
    let base: number | undefined;
    if (cls === '2^n') {
      // Exponential growth with its own base: naive Fibonacci grows like 1.62ⁿ, subsets like 2ⁿ.
      // One extra parameter, which AICc charges for.
      let bestBase = 2;
      for (let b = 1.2; b <= 4.0001; b += 0.02) {
        const t = fitOne(points, cls, b, options);
        if (t && (!r || t.rss < r.rss)) {
          r = t;
          bestBase = b;
        }
      }
      base = Math.round(bestBase * 100) / 100;
      if (r) r = { ...r, k: 3 };
    }
    if (!r) continue;
    const floor = options.errorFloor ?? 0;
    const totalWeight = points.reduce(
      (sum, p) =>
        sum +
        (options.sizeWeight === 'log2'
          ? Math.log2(Math.max(p.n, 2)) ** 2
          : options.sizeWeight === 'log'
            ? Math.log2(Math.max(p.n, 2))
            : 1),
      0,
    );
    const rss = Math.max(r.rss + floor * floor * totalWeight, 1e-12 * m);
    const k = r.k;
    // With size weights the RSS is no longer scale-free, so normalise by the total weight.
    const aicc =
      m * Math.log(rss / m) +
      2 * k +
      (m - k - 1 > 0 ? (2 * k * (k + 1)) / (m - k - 1) : 1e6) +
      (RARE.includes(cls) ? (options.rarePenalty ?? 0) : 0);
    raw.push({ cls, c: r.c, d: r.d, rss: r.rss, aicc, ...(base !== undefined ? { base } : {}) });
  }
  if (raw.length === 0) throw new Error('No model could be fitted to these measurements.');

  const minAic = Math.min(...raw.map((r) => r.aicc));
  const rel = raw.map((r) => Math.exp(-(r.aicc - minAic) / 2));
  const total = rel.reduce((a, b) => a + b, 0);
  const fits: ModelFit[] = raw
    .map((r, i) => ({ ...r, weight: (rel[i] ?? 0) / total }))
    .sort((a, b) => b.weight - a.weight);
  const best = fits[0] as ModelFit;
  const runnerUp = fits[1];

  // Tie group: contiguous neighbours of the best class whose weight is within TIE_RATIO of it.
  const order = CANDIDATES;
  const idx = order.indexOf(best.cls);
  const close = (c: ComplexityClass) => {
    const f = fits.find((x) => x.cls === c);
    return f !== undefined && f.weight >= TIE_RATIO * best.weight;
  };
  let lo = idx;
  let hi = idx;
  while (lo > 0 && close(order[lo - 1] as ComplexityClass)) lo--;
  while (hi < order.length - 1 && close(order[hi + 1] as ComplexityClass)) hi++;
  const tieGroup = order.slice(lo, hi + 1);

  // Inconclusive: too few points, or a strong rival that isn't a neighbour.
  let reason: string | undefined;
  if (m < 4) reason = `Only ${m} sizes could be measured; at least 4 are needed.`;
  else if (
    fits.some((f) => f !== best && f.weight >= TIE_RATIO * best.weight && !tieGroup.includes(f.cls))
  ) {
    reason = 'The measurements fit unrelated growth rates about equally well (noisy timings).';
  } else if (tieGroup.length > 3) {
    reason = 'The measurements can’t separate several neighbouring growth rates.';
  }

  return {
    fits,
    best,
    ...(runnerUp ? { runnerUp } : {}),
    tieGroup,
    confidence: best.weight,
    inconclusive: reason !== undefined,
    ...(reason ? { reason } : {}),
  };
}

/** Predicted y at size n for a fitted model. */
export function predict(fit: Pick<ModelFit, 'cls' | 'c' | 'd' | 'base'>, n: number): number {
  const f = fit.cls === '2^n' ? (fit.base ?? 2) ** Math.min(n, 1000) : growth(fit.cls, n);
  return fit.c * f + fit.d;
}
