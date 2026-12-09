import { describe, expect, it } from 'vitest';
import { parseProblemText, parseValue } from './statement';

const TWO_SUM = `1. Two Sum
Easy
Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.

Example 1:

Input: nums = [2,7,11,15], target = 9
Output: [0,1]
Explanation: Because nums[0] + nums[1] == 9, we return [0, 1].

Example 2:

Input: nums = [3,2,4], target = 6
Output: [1,2]

Constraints:

2 <= nums.length <= 10^4
-10^9 <= nums[i] <= 10^9
-10^9 <= target <= 10^9
Only one valid answer exists.

Follow-up: Can you come up with an algorithm that is less than O(n2) time complexity?`;

describe('parseProblemText', () => {
  it('reads a pasted LeetCode problem', () => {
    const { problem, parsed } = parseProblemText(TWO_SUM);
    expect(problem.title).toBe('Two Sum');
    expect(problem.statement).toContain('Given an array of integers nums');
    expect(problem.examples).toEqual([
      expect.objectContaining({
        inputs: [
          { name: 'nums', value: [2, 7, 11, 15] },
          { name: 'target', value: 9 },
        ],
        expected: [0, 1],
      }),
      expect.objectContaining({
        inputs: [
          { name: 'nums', value: [3, 2, 4] },
          { name: 'target', value: 6 },
        ],
        expected: [1, 2],
      }),
    ]);
    expect(problem.constraints.map((c) => c.variable)).toEqual([
      'nums.length',
      'nums[i]',
      'target',
    ]);
    expect(parsed.notes).toEqual(['Only one valid answer exists.']);
    expect(problem.statement.startsWith('Given an array')).toBe(true);
    expect(problem.statement).toContain('Follow-up');
  });

  it('reads strings, grids and Python spellings in examples', () => {
    const { problem } = parseProblemText(`Number of Islands
Example 1:
Input: grid = [["1","1","0"],["0","1","0"]]
Output: 1
Example 2:
Input: s = "abc", flag = True, root = [1,null,2]
Output: false
`);
    expect(problem.examples[0]?.inputs[0]?.value).toEqual([
      ['1', '1', '0'],
      ['0', '1', '0'],
    ]);
    expect(problem.examples[1]?.inputs).toEqual([
      { name: 's', value: 'abc' },
      { name: 'flag', value: true },
      { name: 'root', value: [1, null, 2] },
    ]);
    expect(problem.examples[1]?.expected).toBe(false);
  });

  it('keeps going when an example output is prose', () => {
    const { problem } = parseProblemText('T\nExample 1:\nInput: n = 3\nOutput: see explanation\n');
    expect(problem.examples[0]).toMatchObject({ inputs: [{ name: 'n', value: 3 }] });
    expect(problem.examples[0]?.expected).toBeUndefined();
  });

  it('finds bounds in the statement when there is no constraints header', () => {
    const { problem } = parseProblemText(
      'Bubble sort\nSort an array of n integers.\n1 <= nums.length <= 3000\n',
    );
    expect(problem.constraints[0]).toMatchObject({ variable: 'nums.length', max: 3000 });
  });
});

describe('parseValue', () => {
  it.each([
    ['[1,2,3]', [1, 2, 3]],
    ['"abc"', 'abc'],
    ["'abc'", 'abc'],
    ['None', null],
    ['[True, False]', [true, false]],
    ['2.50000', 2.5],
  ])('%s', (text, value) => {
    expect(parseValue(text)).toEqual(value);
  });
});
