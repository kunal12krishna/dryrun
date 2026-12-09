import type { ComplexityClass, Constraint } from '@dryrun/core';

/** What the constraints allow, assuming ~10^8 simple operations per second (spec §6.1). */
export interface ComplexityBudget {
  /** The size-like variable with the largest bound, e.g. `nums.length`. */
  sizeVariable: string;
  maxSize: number;
  /** The slowest-growing class that is *not* safe is above this; this is the most you can afford. */
  allowed: ComplexityClass;
  /** Plain-English explanation for the hint ladder. */
  label: string;
  raw: string;
}

const SIZE_HINT =
  /(\.length|\.size\(\)|^len\(|^sum\(|^n$|^m$|^size$|^tree\.nodes$|^list\.nodes$|^graph\.(nodes|vertices|edges)$|^number of )/;

/** True for quantities that measure input size rather than element values. */
export function isSizeVariable(variable: string): boolean {
  return SIZE_HINT.test(variable.trim());
}

const TIERS: { upTo: number; allowed: ComplexityClass; text: string }[] = [
  { upTo: 12, allowed: 'n!', text: 'O(n!) or O(2ⁿ·n) is fine' },
  { upTo: 25, allowed: '2^n', text: 'O(2ⁿ) is fine' },
  { upTo: 500, allowed: 'n^3', text: 'you can afford about O(n³)' },
  { upTo: 5000, allowed: 'n^2', text: 'you can afford about O(n²)' },
  { upTo: 1e6, allowed: 'n log n', text: 'you need about O(n log n) or better' },
  { upTo: Infinity, allowed: 'n', text: 'you need O(n) or O(log n)' },
];

function formatBound(n: number): string {
  if (n >= 1e4 && Number.isInteger(Math.log10(n))) return `10${toSuperscript(Math.log10(n))}`;
  const lead = n / 10 ** Math.floor(Math.log10(n));
  if (n >= 1e4 && Number.isInteger(lead))
    return `${lead}·10${toSuperscript(Math.floor(Math.log10(n)))}`;
  return n.toLocaleString('en-US');
}

function toSuperscript(k: number): string {
  const digits = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  return String(k)
    .split('')
    .map((d) => digits[Number(d)] ?? d)
    .join('');
}

/** Pick the largest finite size bound and map it to a budget, or null if none was found. */
export function complexityBudget(constraints: Constraint[]): ComplexityBudget | null {
  const sizes = constraints.filter(
    (c) => isSizeVariable(c.variable) && Number.isFinite(c.max) && c.max > 0,
  );
  if (sizes.length === 0) return null;
  const biggest = sizes.reduce((a, b) => (b.max > a.max ? b : a));
  const tier = TIERS.find((t) => biggest.max <= t.upTo) ?? TIERS[TIERS.length - 1];
  if (!tier) return null;
  return {
    sizeVariable: biggest.variable,
    maxSize: biggest.max,
    allowed: tier.allowed,
    label: `${biggest.variable} ≤ ${formatBound(biggest.max)}, so ${tier.text}.`,
    raw: biggest.raw,
  };
}
