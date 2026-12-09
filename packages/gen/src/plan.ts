import type { Constraint, DetectedFunction, JsonValue, ParamType } from '@dryrun/core';
import { Rng } from './random';

export type Shape =
  | 'random'
  | 'sorted'
  | 'reversed'
  | 'equal'
  | 'few-distinct'
  | 'repeated-char'
  | 'line'
  | 'balanced'
  | 'value';

export const SHAPE_LABEL: Record<Shape, string> = {
  random: 'random',
  sorted: 'sorted ascending',
  reversed: 'sorted descending',
  equal: 'all equal',
  'few-distinct': 'few distinct values',
  'repeated-char': 'one repeated character',
  line: 'line-shaped (every node has one child)',
  balanced: 'balanced',
  value: 'the value itself',
};

export interface Range {
  min: number;
  max: number;
}

export interface ParamPlan {
  name: string;
  type: ParamType;
  /** 'size' params grow with n; 'fixed' ones keep a typical size; 'relative' ints follow n (k ≤ n). */
  role: 'size' | 'fixed' | 'relative';
  length: Range;
  values: Range;
  /** For strings and char grids. */
  alphabet: string[];
  sorted: boolean;
  distinct: boolean;
}

export interface InputPlan {
  params: ParamPlan[];
  /** The parameter whose size is n, or null if nothing can scale. */
  sizeParam: string | null;
  /** Largest n the constraints allow for the size parameter. */
  maxN: number;
  minN: number;
  shapes: Shape[];
  /** Why we can't generate inputs, if we can't (e.g. a parameter without a type hint). */
  unsupported: string[];
}

const DEFAULT_INT: Range = { min: -1000, max: 1000 };
const LOWER = 'abcdefghijklmnopqrstuvwxyz'.split('');
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const DIGITS = '0123456789'.split('');

function findConstraint(constraints: Constraint[], ...names: string[]): Constraint | undefined {
  return constraints.find((c) => names.includes(c.variable));
}

function alphabetFor(param: string, notes: string[]): string[] {
  const mine = notes.filter((n) => new RegExp(`\\b${param}\\b`).test(n));
  const text = (mine.length > 0 ? mine : notes).join(' ');
  const quoted = [...text.matchAll(/'(.)'/g)].map((m) => m[1] ?? '').filter(Boolean);
  if (mine.length > 0 && quoted.length > 0) return [...new Set(quoted)];
  if (/symbols|spaces|printable/i.test(text)) {
    return Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
  }
  const out: string[] = [];
  const lower = /lower-?case/i.test(text);
  const upper = /upper-?case/i.test(text);
  if (lower) out.push(...LOWER);
  if (upper) out.push(...UPPER);
  if (!lower && !upper && /english letters|letters/i.test(text)) out.push(...LOWER, ...UPPER);
  if (/digits/i.test(text)) out.push(...DIGITS);
  return out.length > 0 ? out : LOWER;
}

function elementRange(constraints: Constraint[], param: string, type: ParamType): Range {
  const names =
    type.kind === 'treenode' || type.kind === 'listnode'
      ? ['Node.val', 'node.val', `${param}.val`]
      : [`${param}[i]`, `${param}[i][j]`, `${param}[i][0]`, `${param}[j]`, param];
  const c = findConstraint(constraints, ...names);
  const min = c && Number.isFinite(c.min) ? c.min : DEFAULT_INT.min;
  const max = c && Number.isFinite(c.max) ? c.max : DEFAULT_INT.max;
  return { min, max };
}

function lengthRange(
  constraints: Constraint[],
  param: string,
  type: ParamType,
  aliases: Map<string, string>,
): Range {
  const names = [`${param}.length`, `len(${param})`, `${param}.size()`];
  for (const [alias, target] of aliases) if (names.includes(target)) names.push(alias);
  if (type.kind === 'treenode') names.push('tree.nodes');
  if (type.kind === 'listnode') names.push('list.nodes');
  const c = findConstraint(constraints, ...names);
  return {
    min:
      c && Number.isFinite(c.min)
        ? Math.max(0, c.min)
        : type.kind === 'treenode' || type.kind === 'listnode'
          ? 0
          : 1,
    max: c && Number.isFinite(c.max) ? c.max : 1e5,
  };
}

/** Decide how to generate each parameter of `fn` from the problem's constraints and notes. */
export function planInputs(
  fn: DetectedFunction,
  constraints: Constraint[],
  options: {
    notes?: string[];
    aliases?: { name: string; equals: string }[];
    sizeVariable?: string;
    /** The user's explicit choice of which parameter grows. */
    sizeParam?: string;
  } = {},
): InputPlan {
  const notes = options.notes ?? [];
  const aliases = new Map((options.aliases ?? []).map((a) => [a.name, a.equals]));
  const unsupported: string[] = [];

  const params: ParamPlan[] = fn.params.map((p) => {
    if (p.type.kind === 'unknown') unsupported.push(`${p.name}: ${p.type.text}`);
    const noteText = notes.filter((n) => new RegExp(`\\b${p.name}\\b`).test(n)).join(' ');
    return {
      name: p.name,
      type: p.type,
      role: 'fixed',
      length: lengthRange(constraints, p.name, p.type, aliases),
      values:
        p.type.kind === 'int'
          ? intRange(constraints, p.name)
          : elementRange(constraints, p.name, p.type),
      alphabet: alphabetFor(p.name, notes),
      sorted: /sorted|non-?decreasing|ascending/i.test(noteText),
      distinct: /distinct|unique/i.test(noteText),
    };
  });

  // The size parameter: the one tied to the budget's size variable, else the first container,
  // else an int named like a size (fib(n), climbStairs(n)).
  const sizeVar = options.sizeVariable;
  const tied = (p: ParamPlan) =>
    sizeVar !== undefined &&
    (sizeVar === `${p.name}.length` ||
      sizeVar === p.name ||
      aliases.get(sizeVar) === `${p.name}.length` ||
      (sizeVar === 'tree.nodes' && p.type.kind === 'treenode') ||
      (sizeVar === 'list.nodes' && p.type.kind === 'listnode'));
  const container = (p: ParamPlan) =>
    ['array', 'string', 'treenode', 'listnode'].includes(p.type.kind);
  // When every container is tiny (coins.length ≤ 12) but an int is large (amount ≤ 10^4), the
  // int is what the work scales with: DP over an amount, a target, or n itself.
  const largeInt = params
    .filter((p) => p.type.kind === 'int' && p.values.max >= 1000 && p.values.min >= 0)
    .sort((a, b) => b.values.max - a.values.max)[0];
  const containersTiny = params.filter(container).every((p) => p.length.max <= 64);
  const forced = options.sizeParam ? params.find((p) => p.name === options.sizeParam) : undefined;
  const size =
    forced ??
    (largeInt && containersTiny && params.some(container) ? largeInt : undefined) ??
    params.find(tied) ??
    params.find(container) ??
    params.find((p) => p.type.kind === 'int' && /^(n|num|size|len)$/i.test(p.name));

  let maxN = 0;
  let minN = 0;
  if (size) {
    size.role = 'size';
    const r = size.type.kind === 'int' ? size.values : size.length;
    maxN = r.max;
    minN = Math.max(0, r.min);
    // Other containers with the same length bound grow together (nums1/nums2).
    for (const p of params) {
      if (p !== size && container(p) && p.length.max === size.length.max) p.role = 'size';
    }
    // Ints bounded by a size quantity follow n: k ≤ nums.length.
    for (const c of constraints) {
      const p = params.find(
        (q) => q.name === c.variable && q.type.kind === 'int' && q.role === 'fixed',
      );
      if (
        p &&
        c.maxRef &&
        params.some((q) => q.role === 'size' && c.maxRef?.startsWith(`${q.name}.length`))
      ) {
        p.role = 'relative';
      }
      if (p && c.maxRef && size.type.kind === 'int' && c.maxRef.startsWith(size.name))
        p.role = 'relative';
    }
  }

  return {
    params,
    sizeParam: size?.name ?? null,
    maxN,
    minN,
    shapes: size ? shapesFor(size) : ['random'],
    unsupported,
  };
}

function intRange(constraints: Constraint[], name: string): Range {
  const c = findConstraint(constraints, name);
  return {
    min: c && Number.isFinite(c.min) ? c.min : DEFAULT_INT.min,
    max: c && Number.isFinite(c.max) ? c.max : DEFAULT_INT.max,
  };
}

function shapesFor(p: ParamPlan): Shape[] {
  switch (p.type.kind) {
    case 'int':
      return ['value'];
    case 'string':
      return ['random', 'repeated-char'];
    case 'treenode':
      return ['random', 'line', 'balanced'];
    case 'listnode':
      return p.sorted ? ['sorted'] : ['random', 'sorted'];
    case 'array':
      if (p.type.of.kind === 'array') return ['random', 'equal'];
      if (p.sorted) return p.distinct ? ['sorted'] : ['sorted', 'equal'];
      return p.distinct
        ? ['random', 'sorted', 'reversed']
        : ['random', 'sorted', 'reversed', 'equal', 'few-distinct'];
    default:
      return ['random'];
  }
}

/** Build one input (arguments in signature order) of size n and the given shape. */
export function generateInput(plan: InputPlan, n: number, shape: Shape, seed: number): JsonValue[] {
  const rng = new Rng(seed);
  const size = Math.max(plan.minN, Math.min(n, plan.maxN || n));
  return plan.params.map((p) => {
    if (p.role === 'size') return generateValue(p, size, shape, rng);
    if (p.role === 'relative')
      return Math.max(p.values.min, Math.min(size, Math.max(1, Math.floor(size / 2))));
    const typical = Math.max(p.length.min, Math.min(p.length.max, 8));
    return generateValue(p, typical, 'random', rng);
  });
}

function scalar(type: ParamType, range: Range, alphabet: string[], rng: Rng): JsonValue {
  switch (type.kind) {
    case 'int':
      return rng.int(range.min, range.max);
    case 'float':
      return range.min + rng.next() * (range.max - range.min);
    case 'bool':
      return rng.next() < 0.5;
    case 'char':
    case 'string':
      return rng.pick(alphabet);
    default:
      return null;
  }
}

function ints(n: number, p: ParamPlan, shape: Shape, rng: Rng): number[] {
  const { min, max } = p.values;
  let out: number[];
  if (shape === 'equal') {
    out = new Array<number>(n).fill(rng.int(min, max));
  } else if (shape === 'few-distinct') {
    const pool = Array.from({ length: 3 }, () => rng.int(min, max));
    out = Array.from({ length: n }, () => rng.pick(pool));
  } else if (p.distinct && max - min + 1 >= n) {
    const seen = new Set<number>();
    while (seen.size < n) seen.add(rng.int(min, max));
    out = [...seen];
  } else {
    out = Array.from({ length: n }, () => rng.int(min, max));
  }
  if (shape === 'sorted' || p.sorted) out.sort((a, b) => a - b);
  if (shape === 'reversed') out.sort((a, b) => b - a);
  return out;
}

function generateValue(p: ParamPlan, n: number, shape: Shape, rng: Rng): JsonValue {
  const t = p.type;
  switch (t.kind) {
    case 'int':
      return shape === 'value' ? n : rng.int(p.values.min, p.values.max);
    case 'string': {
      if (shape === 'repeated-char') return rng.pick(p.alphabet).repeat(n);
      let s = '';
      for (let i = 0; i < n; i++) s += rng.pick(p.alphabet);
      return s;
    }
    case 'listnode':
      return ints(n, p, shape === 'sorted' ? 'sorted' : 'random', rng);
    case 'treenode':
      return tree(n, p, shape, rng);
    case 'array': {
      if (t.of.kind === 'int') return ints(n, p, shape, rng);
      if (t.of.kind === 'array') {
        // A grid: side length n, capped by the inner length bound when there is one.
        const inner = t.of.of;
        const fill = shape === 'equal' ? scalar(inner, p.values, p.alphabet, rng) : undefined;
        return Array.from({ length: n }, () =>
          Array.from({ length: n }, () => fill ?? scalar(inner, p.values, p.alphabet, rng)),
        );
      }
      return Array.from({ length: n }, () => scalar(t.of, p.values, p.alphabet, rng));
    }
    default:
      return scalar(t, p.values, p.alphabet, rng);
  }
}

/** A binary tree of n nodes in LeetCode level order (`[1,null,2]`), trailing nulls removed. */
function tree(n: number, p: ParamPlan, shape: Shape, rng: Rng): JsonValue {
  if (n === 0) return [];
  const values = ints(n, p, p.sorted ? 'sorted' : 'random', rng);
  // Build child links, then serialise breadth-first.
  const left = new Int32Array(n).fill(-1);
  const right = new Int32Array(n).fill(-1);
  if (shape === 'line') {
    for (let i = 0; i + 1 < n; i++) right[i] = i + 1;
  } else if (shape === 'balanced') {
    for (let i = 0; i < n; i++) {
      if (2 * i + 1 < n) left[i] = 2 * i + 1;
      if (2 * i + 2 < n) right[i] = 2 * i + 2;
    }
  } else {
    // Random tree: attach each node to a random free slot of an earlier node.
    const free: [number, 'l' | 'r'][] = [
      [0, 'l'],
      [0, 'r'],
    ];
    for (let i = 1; i < n; i++) {
      const k = rng.int(0, free.length - 1);
      const [parent, side] = free[k] as [number, 'l' | 'r'];
      free[k] = free[free.length - 1] as [number, 'l' | 'r'];
      free.pop();
      if (side === 'l') left[parent] = i;
      else right[parent] = i;
      free.push([i, 'l'], [i, 'r']);
    }
  }
  const out: (number | null)[] = [];
  const queue: number[] = [0];
  for (let head = 0; head < queue.length; head++) {
    const u = queue[head] as number;
    if (u === -1) {
      out.push(null);
      continue;
    }
    out.push(values[u] ?? 0);
    queue.push(left[u] ?? -1, right[u] ?? -1);
  }
  while (out.length > 0 && out[out.length - 1] === null) out.pop();
  return out;
}
