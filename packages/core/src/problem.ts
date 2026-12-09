import type { JsonValue } from './json';

export type Language = 'cpp' | 'python';

export const LANGUAGE_LABEL: Record<Language, string> = {
  cpp: 'C++',
  python: 'Python',
};

/** A numeric bound parsed from the statement, e.g. `1 <= n <= 10^5`. */
export interface Constraint {
  /** The constrained quantity as written: `n`, `nums.length`, `nums[i]`, `s.length`. */
  variable: string;
  min: number;
  max: number;
  /**
   * Set when a bound was written in terms of another quantity, e.g. `1 <= k <= nums.length`.
   * `min`/`max` then hold the resolved number (or ±Infinity if it couldn't be resolved), and
   * generators use the reference to keep inputs consistent (k never exceeds the array length).
   */
  minRef?: string;
  maxRef?: string;
  /** The original text, so the UI can show what was parsed and the user can fix it. */
  raw: string;
}

export interface Example {
  /** Named inputs as written, e.g. `nums = [2,7,11,15], target = 9`. Matched to the signature by name. */
  inputs: { name: string; value: JsonValue }[];
  /** Undefined when the output couldn't be read as a value. */
  expected?: JsonValue;
  /** The example's text as it appeared in the statement. */
  raw: string;
}

export interface FunctionSignature {
  name: string;
  params: { name: string; type: string }[];
  returnType: string;
}

export interface Problem {
  id?: string;
  source: 'leetcode' | 'paste';
  title: string;
  statement: string;
  constraints: Constraint[];
  examples: Example[];
  functionSignature?: FunctionSignature;
}

export interface Solution {
  language: Language;
  code: string;
  /** Method or function the harness calls, e.g. `twoSum`. Auto-detected, user can override. */
  entryPoint: string;
}
