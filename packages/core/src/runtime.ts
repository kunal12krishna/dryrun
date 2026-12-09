import type { JsonValue } from './json';
import type { Language, Solution } from './problem';

/**
 * The contract every language runtime implements (Python in M1, C++ in M2).
 * Features (complexity, stress, animator) only talk to this interface, never to a
 * specific language. Trace and timing types are added with their milestones (M1, M3).
 */

export interface LoadProgress {
  /** What is downloading or initialising, in words the user understands. */
  stage: string;
  loadedBytes: number;
  /** Undefined when the server does not report a size; the UI then shows bytes only. */
  totalBytes?: number;
}

export interface Diagnostic {
  severity: 'error' | 'warning' | 'note';
  message: string;
  line: number;
  column: number;
  endLine?: number;
  endColumn?: number;
}

export type RunOutcome =
  | { kind: 'ok'; value: JsonValue }
  | { kind: 'runtime-error'; message: string; line?: number }
  | { kind: 'timeout'; limitMs: number };

export interface RunResult {
  outcome: RunOutcome;
  stdout: string;
  wallMs: number;
}

export interface RunOptions {
  timeoutMs: number;
}

/** Opaque handle to a prepared (parsed or compiled) program, owned by the runtime. */
export interface PreparedProgram {
  readonly language: Language;
  readonly id: string;
}

export type PrepareResult =
  | { ok: true; program: PreparedProgram; warnings: Diagnostic[] }
  | { ok: false; diagnostics: Diagnostic[] };

export interface LanguageRuntime {
  readonly language: Language;
  load(onProgress: (p: LoadProgress) => void): Promise<void>;
  prepare(solution: Solution): Promise<PrepareResult>;
  run(program: PreparedProgram, args: JsonValue[], options: RunOptions): Promise<RunResult>;
  dispose(): void;
}
