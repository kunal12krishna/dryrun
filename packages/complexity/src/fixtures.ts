import type { ComplexityClass } from '@dryrun/core';

export interface Fixture {
  name: string;
  expected: ComplexityClass;
  /** Other classes that count as correct (e.g. n² log n vs n² is honestly hard to separate). */
  accept: ComplexityClass[];
  note?: string;
  constraints: string;
  code: string;
}

/** Parse a fixture file: a `#` header (expected, accept, note, constraints) followed by code. */
export function parseFixture(name: string, source: string): Fixture {
  const lines = source.split('\n');
  const header: string[] = [];
  let i = 0;
  while (i < lines.length && (lines[i] ?? '').startsWith('#'))
    header.push((lines[i++] ?? '').replace(/^#\s?/, ''));
  const field = (key: string) =>
    header
      .find((h) => h.startsWith(`${key}:`))
      ?.slice(key.length + 1)
      .trim();
  const expected = field('expected') as ComplexityClass | undefined;
  if (!expected) throw new Error(`${name}: missing "# expected:" header`);
  const ci = header.findIndex((h) => h.startsWith('constraints:'));
  const note = field('note');
  return {
    name,
    expected,
    accept: (field('accept') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean) as ComplexityClass[],
    ...(note ? { note } : {}),
    constraints: ci >= 0 ? header.slice(ci + 1).join('\n') : '',
    code: lines.slice(i).join('\n'),
  };
}
