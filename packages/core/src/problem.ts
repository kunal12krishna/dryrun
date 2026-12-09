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
  /** The original text, so the UI can show what was parsed and the user can fix it. */
  raw: string;
}

export interface Example {
  /** Arguments in signature order. */
  args: JsonValue[];
  expected: JsonValue;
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
