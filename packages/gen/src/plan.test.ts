import type { Constraint, DetectedFunction, ParamType } from '@dryrun/core';
import { describe, expect, it } from 'vitest';
import { generateInput, planInputs } from './plan';
import { Rng } from './random';

const INT: ParamType = { kind: 'int', bits: 64 };
const ARR: ParamType = { kind: 'array', of: INT };
const fn = (params: [string, ParamType][]): DetectedFunction => ({
  language: 'python',
  name: 'f',
  className: 'Solution',
  params: params.map(([name, type]) => ({ name, type, typeText: '' })),
  returnType: INT,
  returnTypeText: 'int',
  line: 1,
});
const c = (
  variable: string,
  min: number,
  max: number,
  extra: Partial<Constraint> = {},
): Constraint => ({
  variable,
  min,
  max,
  raw: '',
  ...extra,
});

describe('Rng', () => {
  it('is deterministic for a seed', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    expect(Array.from({ length: 5 }, () => a.int(0, 100))).toEqual(
      Array.from({ length: 5 }, () => b.int(0, 100)),
    );
  });

  it('stays inside inclusive bounds', () => {
    const r = new Rng(1);
    for (let i = 0; i < 1000; i++) {
      const x = r.int(-3, 3);
      expect(x).toBeGreaterThanOrEqual(-3);
      expect(x).toBeLessThanOrEqual(3);
    }
  });
});

describe('planInputs', () => {
  it('scales the array tied to the size variable and keeps a target fixed (Two Sum)', () => {
    const plan = planInputs(
      fn([
        ['nums', ARR],
        ['target', INT],
      ]),
      [c('nums.length', 2, 1e4), c('nums[i]', -1e9, 1e9), c('target', -1e9, 1e9)],
      { sizeVariable: 'nums.length' },
    );
    expect(plan.sizeParam).toBe('nums');
    expect(plan.maxN).toBe(1e4);
    expect(plan.params.map((p) => p.role)).toEqual(['size', 'fixed']);
    expect(plan.params[0]?.values).toEqual({ min: -1e9, max: 1e9 });
    expect(plan.shapes).toEqual(['random', 'sorted', 'reversed', 'equal', 'few-distinct']);
  });

  it('makes k follow n when k <= nums.length', () => {
    const plan = planInputs(
      fn([
        ['nums', ARR],
        ['k', INT],
      ]),
      [c('nums.length', 1, 1e5), c('k', 1, 1e5, { maxRef: 'nums.length' })],
    );
    expect(plan.params[1]?.role).toBe('relative');
    expect(generateInput(plan, 100, 'random', 1)[1]).toBe(50);
  });

  it('uses the int itself as n for climbStairs(n)', () => {
    const plan = planInputs(fn([['n', INT]]), [c('n', 1, 45)]);
    expect(plan).toMatchObject({ sizeParam: 'n', maxN: 45, shapes: ['value'] });
    expect(generateInput(plan, 30, 'value', 1)).toEqual([30]);
  });

  it('honours "sorted" preconditions from the statement', () => {
    const plan = planInputs(fn([['nums', ARR]]), [c('nums.length', 1, 1e4)], {
      notes: ['nums is sorted in ascending order.'],
    });
    expect(plan.shapes).toEqual(['sorted', 'equal']);
    const [nums] = generateInput(plan, 50, 'sorted', 3) as [number[]];
    expect(nums).toEqual([...nums].sort((a, b) => a - b));
  });

  it('reads the alphabet from the notes', () => {
    const plan = planInputs(fn([['s', { kind: 'string' }]]), [c('s.length', 0, 5e4)], {
      notes: ['s consists of lowercase English letters.'],
    });
    const [s] = generateInput(plan, 200, 'random', 9) as [string];
    expect(s).toMatch(/^[a-z]{200}$/);
  });

  it('reads quoted characters for grids', () => {
    const grid: ParamType = { kind: 'array', of: { kind: 'array', of: { kind: 'string' } } };
    const plan = planInputs(fn([['grid', grid]]), [c('m', 1, 300)], {
      notes: ["grid[i][j] is '0' or '1'."],
    });
    const [g] = generateInput(plan, 6, 'random', 2) as [string[][]];
    expect(g).toHaveLength(6);
    expect(g.flat().every((x) => x === '0' || x === '1')).toBe(true);
  });

  it('reports parameters it cannot generate', () => {
    const plan = planInputs(fn([['x', { kind: 'unknown', text: 'no type hint' }]]), []);
    expect(plan.unsupported).toEqual(['x: no type hint']);
  });

  it('clamps n to the constraint range', () => {
    const plan = planInputs(fn([['nums', ARR]]), [c('nums.length', 2, 10)]);
    expect((generateInput(plan, 1000, 'random', 1)[0] as number[]).length).toBe(10);
    expect((generateInput(plan, 0, 'random', 1)[0] as number[]).length).toBe(2);
  });
});

describe('array shapes', () => {
  const plan = planInputs(fn([['nums', ARR]]), [c('nums.length', 1, 1e5), c('nums[i]', 0, 100)]);
  const gen = (shape: Parameters<typeof generateInput>[2]) =>
    generateInput(plan, 40, shape, 7)[0] as number[];

  it('produces each shape', () => {
    expect(gen('sorted')).toEqual([...gen('sorted')].sort((a, b) => a - b));
    expect(gen('reversed')).toEqual([...gen('reversed')].sort((a, b) => b - a));
    expect(new Set(gen('equal')).size).toBe(1);
    expect(new Set(gen('few-distinct')).size).toBeLessThanOrEqual(3);
    expect(gen('random').every((x) => x >= 0 && x <= 100)).toBe(true);
  });
});

describe('trees', () => {
  const plan = planInputs(fn([['root', { kind: 'treenode' }]]), [c('tree.nodes', 0, 1e4)]);
  const nodes = (t: (number | null)[]) => t.filter((x) => x !== null).length;

  it('builds n-node trees in LeetCode level order', () => {
    for (const shape of ['random', 'line', 'balanced'] as const) {
      const [t] = generateInput(plan, 31, shape, 5) as [(number | null)[]];
      expect(nodes(t)).toBe(31);
      expect(t[t.length - 1]).not.toBeNull();
    }
  });

  it('line trees have one child per level', () => {
    const [t] = generateInput(plan, 4, 'line', 1) as [(number | null)[]];
    expect(t.map((x) => x === null)).toEqual([false, true, false, true, false, true, false]);
  });

  it('balanced trees are complete', () => {
    const [t] = generateInput(plan, 7, 'balanced', 1) as [(number | null)[]];
    expect(t).toHaveLength(7);
    expect(t.every((x) => x !== null)).toBe(true);
  });

  it('allows an empty tree', () => {
    expect(generateInput(plan, 0, 'random', 1)).toEqual([[]]);
  });
});
