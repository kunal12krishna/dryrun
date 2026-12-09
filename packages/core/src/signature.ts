import type { Language } from './problem';

/**
 * A parameter or return type, independent of language. `List[List[int]]` in Python and
 * `vector<vector<int>>&` in C++ both become `{ kind: 'array', of: { kind: 'array', of: int } }`.
 */
export type ParamType =
  | { kind: 'int'; bits: 32 | 64 }
  | { kind: 'float' }
  | { kind: 'bool' }
  | { kind: 'char' }
  | { kind: 'string' }
  | { kind: 'array'; of: ParamType }
  | { kind: 'listnode' }
  | { kind: 'treenode' }
  | { kind: 'void' }
  /** Something we can't generate or compare yet, kept as written so the UI can say what it is. */
  | { kind: 'unknown'; text: string };

export interface DetectedParam {
  name: string;
  type: ParamType;
  /** The type as written, e.g. `List[int]` or `vector<int>&`. */
  typeText: string;
}

/** A function or method the harness could call. */
export interface DetectedFunction {
  language: Language;
  name: string;
  /** Enclosing class, e.g. `Solution`, or undefined for a free function. */
  className?: string;
  params: DetectedParam[];
  returnType: ParamType;
  returnTypeText: string;
  /** 1-based line of the definition. */
  line: number;
}

export function formatParamType(t: ParamType): string {
  switch (t.kind) {
    case 'int':
      return t.bits === 64 ? 'int64' : 'int';
    case 'array':
      return `${formatParamType(t.of)}[]`;
    case 'unknown':
      return t.text;
    default:
      return t.kind;
  }
}

/** Nesting depth of arrays: 0 for scalars, 1 for int[], 2 for a grid. */
export function arrayDepth(t: ParamType): number {
  return t.kind === 'array' ? 1 + arrayDepth(t.of) : 0;
}

/**
 * The method LeetCode would call: the first public method of `class Solution`, else the first
 * public top-level function. Helpers (`_dfs`, `__init__`) are skipped.
 */
export function pickEntryPoint(functions: DetectedFunction[]): DetectedFunction | undefined {
  const isPublic = (f: DetectedFunction) => !f.name.startsWith('_');
  return (
    functions.find((f) => f.className === 'Solution' && isPublic(f)) ??
    functions.find((f) => f.className === undefined && isPublic(f)) ??
    functions.find(isPublic)
  );
}
