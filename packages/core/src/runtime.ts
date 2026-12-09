import type { JsonValue } from './json';
import type { Language } from './problem';
import type { DetectedFunction } from './signature';

/**
 * The contract every language runtime implements (Python in M1, C++ in M2).
 * Features (complexity, stress, animator) only talk to this interface, never to a
 * specific language. Trace types are added in M3 (ADR 002).
 */

export interface LoadProgress {
  /** What is downloading or initialising, in words the user understands. */
  stage: string;
  loadedBytes: number;
  /** Undefined when the size isn't known; the UI then shows bytes only. */
  totalBytes?: number;
  /** Bytes that actually came over the network (0 when everything was cached). */
  downloadedBytes?: number;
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
  | { kind: 'timeout'; limitMs: number }
  /**
   * The recursion went too deep. `source` says whose limit it was: the language's own
   * (Python's `sys.getrecursionlimit()`, which the user can raise) or the browser's stack
   * (which nothing on the page can raise). See ADR 009.
   */
  | {
      kind: 'recursion';
      message: string;
      line?: number;
      source: 'language-limit' | 'browser-stack';
      limit?: number;
    }
  /** The runtime itself failed and was restarted; the solution may be fine. */
  | { kind: 'crashed'; message: string };

export interface RunResult {
  outcome: RunOutcome;
  stdout: string;
  wallMs: number;
}

export interface RunOptions {
  timeoutMs: number;
}

/** One timed input. `seconds` is the median per call over the repetitions. */
export type TimingSample =
  | { ok: true; seconds: number; samples: number[]; batch: number }
  | { ok: false; error: RunOutcome };

export interface TimeOptions {
  reps: number;
  /** Batch fast calls until one timed block lasts at least this long. */
  minBlockSeconds: number;
  /** Stop timing further inputs after this long. */
  budgetSeconds: number;
  timeoutMs: number;
}

/** One counted input: executed user-code steps plus a cost model for hidden built-in work. */
export type OpCountSample =
  { ok: true; ops: number; maxDepth: number } | { ok: false; error: RunOutcome; maxDepth: number };

/** What a runtime measured about recursion when it started (ADR 009). */
export interface RecursionLimit {
  /** Deepest recursion that runs on the language's own call path, e.g. Python's recursion limit. */
  languageLimit: number;
  /**
   * Deepest recursion the browser's stack allows on the paths that use it (C++ calls; Python
   * recursion through C code such as generators). Undefined until measured.
   */
  browserStackDepth?: number;
  /** Whether JSPI (a separate, growable stack) is in use. */
  jspi: boolean;
}

export interface RuntimeInfo {
  version: string;
  recursion: RecursionLimit;
}

export interface Diagnostics {
  ok: false;
  diagnostics: Diagnostic[];
}

export type PrepareResult = { ok: true } | Diagnostics;

export interface PrepareRequest {
  code: string;
  entry: DetectedFunction;
}

export interface LanguageRuntime {
  readonly language: Language;
  load(onProgress: (p: LoadProgress) => void): Promise<RuntimeInfo>;
  prepare(request: PrepareRequest): Promise<PrepareResult>;
  run(args: JsonValue[], options: RunOptions): Promise<RunResult>;
  time(inputs: JsonValue[][], options: TimeOptions): Promise<TimingSample[]>;
  countOps(inputs: JsonValue[][], options: { timeoutMs: number }): Promise<OpCountSample[]>;
  dispose(): void;
}
