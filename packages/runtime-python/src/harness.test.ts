import type { DetectedFunction, ParamType } from '@dryrun/core';
import { loadPyodide } from 'pyodide';
import { beforeAll, describe, expect, it } from 'vitest';
import { PythonHarness } from './harness';

const INT: ParamType = { kind: 'int', bits: 64 };
const ARR: ParamType = { kind: 'array', of: INT };
const entry = (
  name: string,
  params: [string, ParamType][],
  returnType: ParamType,
  className = 'Solution',
): DetectedFunction => ({
  language: 'python',
  name,
  ...(className ? { className } : {}),
  params: params.map(([n, type]) => ({ name: n, type, typeText: '' })),
  returnType,
  returnTypeText: '',
  line: 1,
});

let h: PythonHarness;
beforeAll(async () => {
  h = PythonHarness.create(await loadPyodide(), { jspi: false });
}, 60_000);

describe('PythonHarness', () => {
  it('runs a LeetCode method with the usual imports available', async () => {
    const code = `
class Solution:
    def topKFrequent(self, nums: List[int], k: int) -> List[int]:
        return [x for x, _ in Counter(nums).most_common(k)]
`;
    expect(
      await h.prepare(
        code,
        entry(
          'topKFrequent',
          [
            ['nums', ARR],
            ['k', INT],
          ],
          ARR,
        ),
      ),
    ).toEqual({ ok: true });
    const r = await h.run([[1, 1, 1, 2, 2, 3], 2]);
    expect(r.outcome).toEqual({ kind: 'ok', value: [1, 2] });
  });

  it('reports syntax errors with a line number', async () => {
    const r = await h.prepare(
      'class Solution:\n    def f(self) -> int\n        return 1\n',
      entry('f', [], INT),
    );
    expect(r).toMatchObject({ ok: false, diagnostics: [{ line: 2 }] });
  });

  it('reports a missing entry point instead of failing later', async () => {
    const r = await h.prepare('class Solution:\n    pass\n', entry('twoSum', [], INT));
    expect(r).toMatchObject({
      ok: false,
      diagnostics: [{ message: 'NameError: Solution.twoSum is not a method' }],
    });
  });

  it('judges in-place problems by the mutated first argument', async () => {
    const code = `
class Solution:
    def sortColors(self, nums: List[int]) -> None:
        nums.sort()
`;
    await h.prepare(code, entry('sortColors', [['nums', ARR]], { kind: 'void' }));
    expect((await h.run([[2, 0, 2, 1, 1, 0]])).outcome).toEqual({
      kind: 'ok',
      value: [0, 0, 1, 1, 2, 2],
    });
  });

  it('converts linked lists and trees both ways', async () => {
    const code = `
class Solution:
    def reverseList(self, head: Optional[ListNode]) -> Optional[ListNode]:
        prev = None
        while head:
            head.next, prev, head = prev, head, head.next
        return prev
    def invertTree(self, root: Optional[TreeNode]) -> Optional[TreeNode]:
        if root:
            root.left, root.right = self.invertTree(root.right), self.invertTree(root.left)
        return root
`;
    await h.prepare(
      code,
      entry('reverseList', [['head', { kind: 'listnode' }]], { kind: 'listnode' }),
    );
    expect((await h.run([[1, 2, 3, 4, 5]])).outcome).toEqual({
      kind: 'ok',
      value: [5, 4, 3, 2, 1],
    });
    await h.prepare(
      code,
      entry('invertTree', [['root', { kind: 'treenode' }]], { kind: 'treenode' }),
    );
    expect((await h.run([[4, 2, 7, 1, 3, 6, 9]])).outcome).toEqual({
      kind: 'ok',
      value: [4, 7, 2, 9, 6, 3, 1],
    });
    expect((await h.run([[1, null, 2]])).outcome).toEqual({ kind: 'ok', value: [1, 2] });
  });

  it('captures stdout and runtime errors with the user line', async () => {
    const code =
      'class Solution:\n    def f(self, n: int) -> int:\n        print("n is", n)\n        return 10 // n\n';
    await h.prepare(code, entry('f', [['n', INT]], INT));
    const ok = await h.run([5]);
    expect(ok.stdout).toBe('n is 5\n');
    const bad = await h.run([0]);
    expect(bad.outcome).toEqual({
      kind: 'runtime-error',
      message: 'ZeroDivisionError: division by zero',
      line: 4,
    });
  });

  it("reports Python's recursion limit as the language's limit, not the browser's", async () => {
    const code =
      'class Solution:\n    def f(self, n: int) -> int:\n        return 0 if n == 0 else 1 + self.f(n - 1)\n';
    await h.prepare(code, entry('f', [['n', INT]], INT));
    expect((await h.run([5000])).outcome).toMatchObject({
      kind: 'recursion',
      source: 'language-limit',
    });
  });

  it('memoised recursion goes deep with @cache once the limit is raised (pure-Python cache)', async () => {
    const code = `
import sys
sys.setrecursionlimit(200000)
class Solution:
    def climbStairs(self, n: int) -> int:
        @cache
        def ways(i):
            return 1 if i <= 1 else ways(i - 1) + ways(i - 2)
        return ways(n) % 1000000007
`;
    await h.prepare(code, entry('climbStairs', [['n', INT]], INT));
    expect((await h.run([50000])).outcome).toMatchObject({ kind: 'ok' });
  });

  it('starts every call cold: fresh Solution, cleared caches', async () => {
    const code = `
class Solution:
    calls = 0
    @lru_cache(None)
    def fib(self, n: int) -> int:
        Solution.calls += 1
        return n if n < 2 else self.fib(n - 1) + self.fib(n - 2)
`;
    await h.prepare(code, entry('fib', [['n', INT]], INT));
    const [a, b] = await h.countOps([[200], [200]]);
    expect(a).toMatchObject({ ok: true });
    expect(b).toEqual(a);
  });

  it('times inputs and reports per-call seconds', async () => {
    await h.prepare(
      'def total(a: List[int]) -> int:\n    return sum(a)\n',
      entry('total', [['a', ARR]], INT, ''),
    );
    const rows = await h.time([[[1, 2, 3]], [Array.from({ length: 50_000 }, (_, i) => i)]], {
      reps: 3,
      minBlockSeconds: 0.002,
      budgetSeconds: 5,
    });
    expect(rows).toHaveLength(2);
    const [small, big] = rows as unknown as [
      { ok: true; seconds: number; batch: number },
      { ok: true; seconds: number },
    ];
    expect(small.batch).toBeGreaterThan(1);
    expect(big.seconds).toBeGreaterThan(small.seconds);
  });

  it('counts hidden linear work in built-ins (list.insert(0, x))', async () => {
    const code =
      'def build(a: List[int]) -> List[int]:\n    out = []\n    for x in a:\n        out.insert(0, x)\n    return out\n';
    await h.prepare(code, entry('build', [['a', ARR]], ARR, ''));
    const [small, big] = (await h.countOps([
      [Array.from({ length: 200 }, () => 1)],
      [Array.from({ length: 400 }, () => 1)],
    ])) as {
      ok: true;
      ops: number;
    }[];
    expect(big!.ops / small!.ops).toBeGreaterThan(3.5);
  });

  it('tracks recursion depth while counting', async () => {
    const code = 'def depth(n: int) -> int:\n    return 0 if n == 0 else 1 + depth(n - 1)\n';
    await h.prepare(code, entry('depth', [['n', INT]], INT, ''));
    expect(await h.countOps([[50]])).toEqual([{ ok: true, ops: 51 * 1, maxDepth: 51 }]);
  });

  it('memoised recursion as deep as CPython allows works under the default limit', async () => {
    // CPython's C lru_cache counts one frame per level, so depth 900 passes under the 1000 limit.
    const code = `
class Solution:
    def climbStairs(self, n: int) -> int:
        @cache
        def ways(i):
            return 1 if i <= 1 else ways(i - 1) + ways(i - 2)
        return ways(n)
    def limit(self, n: int) -> int:
        return sys.getrecursionlimit()
`;
    await h.prepare(code, entry('climbStairs', [['n', INT]], INT));
    expect((await h.run([900])).outcome).toMatchObject({ kind: 'ok' });
    await h.prepare(code, entry('limit', [['n', INT]], INT));
    expect((await h.run([0])).outcome).toEqual({ kind: 'ok', value: 1000 });
  });

  it('times long linked lists without deep-copying them', async () => {
    const code =
      'class Solution:\n    def length(self, head: Optional[ListNode]) -> int:\n        n = 0\n        while head:\n            n, head = n + 1, head.next\n        return n\n';
    await h.prepare(code, entry('length', [['head', { kind: 'listnode' }]], INT));
    const [r] = await h.time([[Array.from({ length: 20_000 }, (_, i) => i)]], {
      reps: 2,
      minBlockSeconds: 0.001,
      budgetSeconds: 5,
    });
    expect(r).toMatchObject({ ok: true });
  });
});
