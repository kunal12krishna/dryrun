import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import { createSignatureParser, pickEntryPoint, type SignatureParser } from './signatures';

const require = createRequire(import.meta.url);
let parser: SignatureParser;

beforeAll(async () => {
  parser = await createSignatureParser({
    runtime: () =>
      new Uint8Array(readFileSync(require.resolve('web-tree-sitter/web-tree-sitter.wasm'))),
    grammar: () =>
      new Uint8Array(readFileSync(require.resolve('tree-sitter-python/tree-sitter-python.wasm'))),
  });
});

const detect = (code: string) => parser.detect('python', code);

describe('Python signatures', () => {
  it('reads a LeetCode method with type hints', () => {
    const [fn] = detect(`
class Solution:
    def twoSum(self, nums: List[int], target: int) -> List[int]:
        return []
`);
    expect(fn).toMatchObject({
      name: 'twoSum',
      className: 'Solution',
      line: 3,
      params: [
        {
          name: 'nums',
          type: { kind: 'array', of: { kind: 'int', bits: 64 } },
          typeText: 'List[int]',
        },
        { name: 'target', type: { kind: 'int', bits: 64 }, typeText: 'int' },
      ],
      returnType: { kind: 'array', of: { kind: 'int', bits: 64 } },
    });
  });

  it('maps Optional[TreeNode], builtin generics and grids', () => {
    const fns = detect(`
class Solution:
    def maxDepth(self, root: Optional[TreeNode]) -> int: ...
    def numIslands(self, grid: list[list[str]]) -> int: ...
    def reverseList(self, head: ListNode | None) -> ListNode | None: ...
`);
    expect(fns.map((f) => f.params[0]?.type)).toEqual([
      { kind: 'treenode' },
      { kind: 'array', of: { kind: 'array', of: { kind: 'string' } } },
      { kind: 'listnode' },
    ]);
    expect(fns[2]?.returnType).toEqual({ kind: 'listnode' });
  });

  it('marks missing hints as unknown instead of guessing', () => {
    const [fn] = detect('def solve(nums, k=3):\n    return 0\n');
    expect(fn?.params.map((p) => p.type)).toEqual([
      { kind: 'unknown', text: 'no type hint' },
      { kind: 'unknown', text: 'no type hint' },
    ]);
  });

  it('handles decorators and nested helpers', () => {
    const fns = detect(`
class Solution:
    @staticmethod
    def helper(x: int) -> int: return x
    def climbStairs(self, n: int) -> int:
        @cache
        def dp(i: int) -> int: return 1
        return dp(n)
`);
    expect(fns.map((f) => f.name)).toEqual(['helper', 'climbStairs']);
  });
});

describe('pickEntryPoint', () => {
  it('prefers the first public method of Solution over helper classes and functions', () => {
    const fns = detect(`
class ListNode:
    def __init__(self, val=0, next=None): self.val = val
def helper(a: int) -> int: return a
class Solution:
    def _dfs(self, i: int) -> int: return i
    def lengthOfLongestSubstring(self, s: str) -> int: return 0
`);
    expect(pickEntryPoint(fns)?.name).toBe('lengthOfLongestSubstring');
  });

  it('falls back to a top-level function', () => {
    expect(
      pickEntryPoint(detect('def bubble_sort(a: List[int]) -> List[int]:\n    return a\n'))?.name,
    ).toBe('bubble_sort');
  });

  it('returns undefined for code with no functions', () => {
    expect(pickEntryPoint(detect('x = 1\n'))).toBeUndefined();
  });
});
