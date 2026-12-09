import type { JsonValue } from '@dryrun/core';

export type Verdict = 'pass' | 'fail' | 'same-items-different-order' | 'no-expected';

const close = (a: number, b: number) =>
  a === b || Math.abs(a - b) <= 1e-5 * Math.max(1, Math.abs(a), Math.abs(b));

export function jsonEqual(a: JsonValue, b: JsonValue): boolean {
  if (typeof a === 'number' && typeof b === 'number') return close(a, b);
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => jsonEqual(x, b[i] as JsonValue));
  if (
    a &&
    b &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    !Array.isArray(a) &&
    !Array.isArray(b)
  ) {
    const ka = Object.keys(a);
    return (
      ka.length === Object.keys(b).length &&
      ka.every((k) => k in b && jsonEqual(a[k] as JsonValue, b[k] as JsonValue))
    );
  }
  return a === b;
}

const canonical = (v: JsonValue): string => JSON.stringify(v);

/**
 * Exact comparison (floats within 1e-5). When it fails but the top-level arrays hold the same
 * items, say so: many problems accept any order. Choosing a comparator arrives with Debug (M5).
 */
export function compareOutput(expected: JsonValue | undefined, actual: JsonValue): Verdict {
  if (expected === undefined) return 'no-expected';
  if (jsonEqual(expected, actual)) return 'pass';
  if (Array.isArray(expected) && Array.isArray(actual) && expected.length === actual.length) {
    const a = expected.map(canonical).sort();
    const b = actual.map(canonical).sort();
    if (a.every((x, i) => x === b[i])) return 'same-items-different-order';
  }
  return 'fail';
}
