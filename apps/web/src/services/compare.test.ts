import { describe, expect, it } from 'vitest';
import { compareOutput } from './compare';

describe('compareOutput', () => {
  it('passes equal values, with float tolerance', () => {
    expect(compareOutput([0, 1], [0, 1])).toBe('pass');
    expect(compareOutput(2.5, 2.5000001)).toBe('pass');
    expect(compareOutput({ a: [1] }, { a: [1] })).toBe('pass');
  });

  it('fails different values', () => {
    expect(compareOutput([0, 1], [0, 2])).toBe('fail');
    expect(compareOutput(3, 2)).toBe('fail');
  });

  it('notices same items in a different order', () => {
    expect(compareOutput([[1, 2], [3]], [[3], [1, 2]])).toBe('same-items-different-order');
  });

  it('has nothing to compare when the expected output was unreadable', () => {
    expect(compareOutput(undefined, 1)).toBe('no-expected');
  });
});
