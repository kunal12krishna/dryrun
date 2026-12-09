/**
 * Growth classes shared by the constraint budget (approach) and the fitter (complexity).
 * Ordered from slowest-growing to fastest-growing.
 */
export const COMPLEXITY_CLASSES = [
  '1',
  'log n',
  'n',
  'n log n',
  'n log^2 n',
  'n^2',
  'n^2 log n',
  'n^3',
  '2^n',
  'n!',
] as const;

export type ComplexityClass = (typeof COMPLEXITY_CLASSES)[number];

/** Display form, e.g. 'n log^2 n' -> 'O(n log² n)'. */
export function formatComplexity(c: ComplexityClass): string {
  const pretty = c.replace('^2', '²').replace('^3', '³').replace('2^n', '2ⁿ');
  return `O(${pretty})`;
}

/** -1 if a grows slower than b, 0 if equal, 1 if faster. */
export function compareComplexity(a: ComplexityClass, b: ComplexityClass): number {
  return Math.sign(COMPLEXITY_CLASSES.indexOf(a) - COMPLEXITY_CLASSES.indexOf(b));
}
