import { describe, expect, it } from 'vitest';
import { fuzzyFilter, fuzzyScore } from './fuzzy';

const titles = [
  'Run examples',
  'Analyse complexity',
  'Start stress test',
  'Switch to Python',
  'Show keyboard shortcuts',
];

describe('fuzzy', () => {
  it('matches subsequences and rejects missing characters', () => {
    expect(fuzzyScore('anc', 'Analyse complexity')).not.toBeNull();
    expect(fuzzyScore('xyz', 'Analyse complexity')).toBeNull();
  });

  it('keeps the original order for an empty query', () => {
    expect(fuzzyFilter(titles, '', (t) => t)).toEqual(titles);
  });

  it('ranks word-start matches first', () => {
    expect(fuzzyFilter(titles, 'st', (t) => t)[0]).toBe('Start stress test');
    expect(fuzzyFilter(titles, 'py', (t) => t)[0]).toBe('Switch to Python');
  });

  it('is case-insensitive and ignores spaces in the query', () => {
    expect(fuzzyFilter(titles, 'RUN EX', (t) => t)[0]).toBe('Run examples');
  });
});
