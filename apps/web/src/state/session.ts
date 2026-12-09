import {
  complexityBudget,
  parseProblemText,
  type ComplexityBudget,
  type ParsedConstraints,
} from '@dryrun/approach';
import type { ComplexityResult, Mode } from '@dryrun/complexity';
import { pickEntryPoint } from '@dryrun/core';
import type {
  Constraint,
  Diagnostic,
  DetectedFunction,
  JsonValue,
  LoadProgress,
  Problem,
  RunOutcome,
  RuntimeInfo,
} from '@dryrun/core';
import { create } from 'zustand';
import type { Verdict } from '../services/compare';

export interface ExampleResult {
  index: number;
  args: JsonValue[];
  outcome: RunOutcome;
  verdict: Verdict | 'error';
  stdout: string;
  wallMs: number;
}

export type RuntimeStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface ComplexityProgress {
  phase: 'loading' | 'shapes' | 'ladder' | 'fitting';
  n?: number;
  done: number;
  total: number;
}

interface SessionState {
  problem: Problem | null;
  parsed: ParsedConstraints | null;
  budget: ComplexityBudget | null;

  functions: DetectedFunction[];
  /** User's choice of entry point; null means "auto-detect". */
  entryOverride: string | null;

  runtime: {
    status: RuntimeStatus;
    progress: LoadProgress | null;
    info: RuntimeInfo | null;
    error: string | null;
  };

  run: {
    status: 'idle' | 'running' | 'done';
    results: ExampleResult[];
    diagnostics: Diagnostic[];
    /** Why nothing ran, e.g. "Add a problem with examples first." */
    message: string | null;
  };

  complexity: {
    status: 'idle' | 'running' | 'done' | 'error';
    mode: Mode;
    /** User's choice of which parameter grows; null means "auto". */
    sizeParamOverride: string | null;
    progress: ComplexityProgress | null;
    result: ComplexityResult | null;
    error: string | null;
  };

  setProblemText: (text: string) => void;
  clearProblem: () => void;
  updateConstraint: (index: number, patch: Partial<Pick<Constraint, 'min' | 'max'>>) => void;
  setFunctions: (functions: DetectedFunction[]) => void;
  setEntryOverride: (name: string | null) => void;
  setComplexityMode: (mode: Mode) => void;
  setSizeParamOverride: (name: string | null) => void;
}

export const useSession = create<SessionState>()((set) => ({
  problem: null,
  parsed: null,
  budget: null,
  functions: [],
  entryOverride: null,
  runtime: { status: 'idle', progress: null, info: null, error: null },
  run: { status: 'idle', results: [], diagnostics: [], message: null },
  complexity: {
    status: 'idle',
    mode: 'time',
    sizeParamOverride: null,
    progress: null,
    result: null,
    error: null,
  },

  setProblemText: (text) => {
    const { problem, parsed } = parseProblemText(text);
    set({
      problem,
      parsed,
      budget: complexityBudget(problem.constraints),
      run: { status: 'idle', results: [], diagnostics: [], message: null },
      complexity: {
        ...useSession.getState().complexity,
        status: 'idle',
        result: null,
        error: null,
        sizeParamOverride: null,
      },
    });
  },
  clearProblem: () => set({ problem: null, parsed: null, budget: null }),
  updateConstraint: (index, patch) =>
    set((s) => {
      if (!s.problem || !s.parsed) return {};
      const constraints = s.problem.constraints.map((c, i) =>
        i === index ? { ...c, ...patch } : c,
      );
      return {
        problem: { ...s.problem, constraints },
        parsed: { ...s.parsed, constraints },
        budget: complexityBudget(constraints),
      };
    }),
  setFunctions: (functions) => set({ functions }),
  setEntryOverride: (entryOverride) => set({ entryOverride }),
  setComplexityMode: (mode) => set((s) => ({ complexity: { ...s.complexity, mode } })),
  setSizeParamOverride: (sizeParamOverride) =>
    set((s) => ({ complexity: { ...s.complexity, sizeParamOverride } })),
}));

/** The entry point: the user's override if it still exists, else the auto-detected one. */
export function selectEntry(
  s: Pick<SessionState, 'functions' | 'entryOverride'>,
): DetectedFunction | undefined {
  return (
    (s.entryOverride ? s.functions.find((f) => f.name === s.entryOverride) : undefined) ??
    pickEntryPoint(s.functions)
  );
}
