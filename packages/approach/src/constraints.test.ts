import { describe, expect, it } from 'vitest';
import { complexityBudget } from './budget';
import { parseConstraints } from './constraints';
import { evaluateNumber } from './numbers';

/** [constraint text, variable, min, max] from real LeetCode / Codeforces statements. */
const SINGLE: [string, string, number, number][] = [
  ['2 <= nums.length <= 10^4', 'nums.length', 2, 1e4],
  ['-10^9 <= nums[i] <= 10^9', 'nums[i]', -1e9, 1e9],
  ['1 <= n <= 10⁵', 'n', 1, 1e5],
  ['1 ≤ n ≤ 2 · 10⁵', 'n', 1, 2e5],
  ['0 <= s.length <= 5 * 10^4', 's.length', 0, 5e4],
  ['1 <= nums.length <= 1e5', 'nums.length', 1, 1e5],
  ['1 <= k <= 10**9', 'k', 1, 1e9],
  ['-2^31 <= x <= 2^31 - 1', 'x', -(2 ** 31), 2 ** 31 - 1],
  ['-2³¹ <= val <= 2³¹ - 1', 'val', -(2 ** 31), 2 ** 31 - 1],
  ['0 <= x < 2^31', 'x', 0, 2 ** 31 - 1],
  ['1 < n < 100', 'n', 2, 99],
  ['1 <= height.length <= 10^5', 'height.length', 1, 1e5],
  ['0 <= height[i] <= 10^4', 'height[i]', 0, 1e4],
  ['1 <= grid[i][j] <= 100', 'grid[i][j]', 1, 100],
  ['-100 <= Node.val <= 100', 'Node.val', -100, 100],
  ['1 <= words[i].length <= 30', 'words[i].length', 1, 30],
  ['1 <= sum(words[i].length) <= 10^5', 'sum(words[i].length)', 1, 1e5],
  ['1 <= n <= 2 × 10^5', 'n', 1, 2e5],
  ['1 ≤ n ≤ 1,000', 'n', 1, 1000],
  ['0 ≤ a_i ≤ 10^9', 'a_i', 0, 1e9],
  ['10^5 >= n >= 1', 'n', 1, 1e5],
  ['n <= 10^5', 'n', -Infinity, 1e5],
  ['• 1 <= prices.length <= 10^5', 'prices.length', 1, 1e5],
  ['1 <= temperatures.length <= 10^5.', 'temperatures.length', 1, 1e5],
  ['1 <= n <= 10^9 + 7', 'n', 1, 1e9 + 7],
  ['−10⁴ ≤ nums[i] ≤ 10⁴', 'nums[i]', -1e4, 1e4],
  ['0 <= intervals[i][0] <= intervals[i][1] <= 10^4', 'intervals[i][0]', 0, 1e4],
  ['1 <= coins.length <= 12', 'coins.length', 1, 12],
  ['0 <= amount <= 10^4', 'amount', 0, 1e4],
  ['1 <= text1.length, text2.length <= 1000', 'text1.length', 1, 1000],
];

describe('evaluateNumber', () => {
  it.each([
    ['10^5', 1e5],
    ['10⁵', 1e5],
    ['1e5', 1e5],
    ['2 * 10^5', 2e5],
    ['2×10^5', 2e5],
    ['5·10^4', 5e4],
    ['10**9 + 7', 1e9 + 7],
    ['-2^31', -(2 ** 31)],
    ['2^31 - 1', 2 ** 31 - 1],
    ['1,000,000', 1e6],
    ['(10^9 + 7)', 1e9 + 7],
  ])('%s = %d', (text, value) => {
    expect(evaluateNumber(text)).toBe(value);
  });

  it('returns null for symbols', () => {
    expect(evaluateNumber('nums.length')).toBeNull();
    expect(evaluateNumber('n')).toBeNull();
    expect(evaluateNumber('')).toBeNull();
  });
});

describe('parseConstraints: single bounds', () => {
  it.each(SINGLE)('%s', (text, variable, min, max) => {
    const { constraints } = parseConstraints(text);
    const found = constraints.find((c) => c.variable === variable);
    expect(found, JSON.stringify(constraints)).toBeDefined();
    expect(found?.min).toBe(min);
    expect(found?.max).toBe(max);
  });
});

describe('parseConstraints: structure', () => {
  it('splits a variable list across one bound', () => {
    const { constraints } = parseConstraints('1 <= m, n <= 300');
    expect(constraints.map((c) => [c.variable, c.min, c.max])).toEqual([
      ['m', 1, 300],
      ['n', 1, 300],
    ]);
  });

  it('gives every variable in a chain the outer bounds', () => {
    const { constraints } = parseConstraints('0 <= start_i <= end_i <= 10^4');
    expect(constraints.map((c) => c.variable)).toEqual(['start_i', 'end_i']);
    expect(constraints.every((c) => c.min === 0 && c.max === 1e4)).toBe(true);
  });

  it('separates two chains on one line', () => {
    const { constraints } = parseConstraints('1 <= n <= 10^5, 1 <= k <= n');
    expect(constraints.map((c) => c.variable)).toEqual(['n', 'k']);
    expect(constraints[1]).toMatchObject({ maxRef: 'n', max: 1e5 });
  });

  it('joins a bound wrapped over two lines', () => {
    const { constraints } = parseConstraints('1 <= nums.length <=\n10^5');
    expect(constraints[0]).toMatchObject({ variable: 'nums.length', min: 1, max: 1e5 });
  });

  it('joins a line that starts with a comparator', () => {
    const { constraints } = parseConstraints('1 <= n\n<= 2 * 10^5');
    expect(constraints[0]).toMatchObject({ variable: 'n', max: 2e5 });
  });

  it('reads fixed lengths as min = max', () => {
    const { constraints } = parseConstraints('intervals[i].length == 2');
    expect(constraints[0]).toMatchObject({ variable: 'intervals[i].length', min: 2, max: 2 });
  });

  it('records aliases and resolves bounds through them', () => {
    const parsed = parseConstraints(
      [
        'm == grid.length',
        'n == grid[i].length',
        '1 <= m, n <= 300',
        "grid[i][j] is '0' or '1'.",
      ].join('\n'),
    );
    expect(parsed.aliases).toEqual([
      { name: 'm', equals: 'grid.length', raw: 'm == grid.length' },
      { name: 'n', equals: 'grid[i].length', raw: 'n == grid[i].length' },
    ]);
    expect(parsed.notes).toEqual(["grid[i][j] is '0' or '1'."]);
  });

  it('resolves a symbolic upper bound from another constraint', () => {
    const { constraints } = parseConstraints('1 <= nums.length <= 10^5\n1 <= k <= nums.length');
    expect(constraints[1]).toMatchObject({
      variable: 'k',
      min: 1,
      max: 1e5,
      maxRef: 'nums.length',
    });
  });

  it('keeps strictness against a symbolic bound', () => {
    const { constraints } = parseConstraints('1 <= n <= 2000\n0 <= edges[i][0], edges[i][1] < n');
    expect(constraints[1]).toMatchObject({
      variable: 'edges[i][0]',
      min: 0,
      maxRef: 'n - 1',
      max: 1999,
    });
  });

  it('reads "number of nodes ... in the range"', () => {
    expect(
      parseConstraints('The number of nodes in the tree is in the range [0, 10^4].').constraints[0],
    ).toMatchObject({ variable: 'tree.nodes', min: 0, max: 1e4 });
    expect(
      parseConstraints('The number of nodes in the list is in the range [1, 5 * 10^4].')
        .constraints[0],
    ).toMatchObject({ variable: 'list.nodes', min: 1, max: 5e4 });
  });

  it('keeps prose as notes', () => {
    const { constraints, notes } = parseConstraints(
      'Constraints:\n1 <= s.length <= 5 * 10^4\ns consists of English letters, digits, symbols and spaces.\nOnly one valid answer exists.',
    );
    expect(constraints).toHaveLength(1);
    expect(notes).toEqual([
      's consists of English letters, digits, symbols and spaces.',
      'Only one valid answer exists.',
    ]);
  });

  it('parses a full LeetCode constraints block (Two Sum)', () => {
    const { constraints, notes } = parseConstraints(
      `2 <= nums.length <= 10^4\n-10^9 <= nums[i] <= 10^9\n-10^9 <= target <= 10^9\nOnly one valid answer exists.`,
    );
    expect(constraints.map((c) => c.variable)).toEqual(['nums.length', 'nums[i]', 'target']);
    expect(notes).toHaveLength(1);
  });

  it('parses a Codeforces-style sentence', () => {
    const { constraints } = parseConstraints(
      'The first line contains a single integer n (1 ≤ n ≤ 2·10^5).',
    );
    expect(constraints[0]).toMatchObject({ variable: 'n', min: 1, max: 2e5 });
  });

  it('ignores inequalities with !=', () => {
    expect(parseConstraints('nums[i] != nums[j]').constraints).toEqual([]);
  });
});

describe('complexityBudget', () => {
  const budgetFor = (text: string) => complexityBudget(parseConstraints(text).constraints);

  it.each([
    ['1 <= nums.length <= 12', 'n!'],
    ['1 <= n <= 20', '2^n'],
    ['1 <= n <= 500', 'n^3'],
    ['1 <= text1.length, text2.length <= 1000', 'n^2'],
    ['1 <= nums.length <= 5000', 'n^2'],
    ['1 <= nums.length <= 10^5', 'n log n'],
    ['1 <= n <= 10^6', 'n log n'],
    ['1 <= n <= 10^9', 'n'],
  ])('%s -> %s', (text, allowed) => {
    expect(budgetFor(text)?.allowed).toBe(allowed);
  });

  it('uses size variables, not element values', () => {
    const budget = budgetFor('1 <= nums.length <= 10^5\n-10^9 <= nums[i] <= 10^9');
    expect(budget).toMatchObject({ sizeVariable: 'nums.length', maxSize: 1e5, allowed: 'n log n' });
    expect(budget?.label).toBe('nums.length ≤ 10⁵, so you need about O(n log n) or better.');
  });

  it('formats multiples of powers of ten', () => {
    expect(budgetFor('1 <= n <= 2 * 10^5')?.label).toBe(
      'n ≤ 2·10⁵, so you need about O(n log n) or better.',
    );
  });

  it('returns null when there is no size bound', () => {
    expect(budgetFor('-10^9 <= target <= 10^9')).toBeNull();
  });
});
