import type {
  Diagnostic,
  DetectedFunction,
  JsonValue,
  OpCountSample,
  PrepareResult,
  RunOutcome,
  RunResult,
  TimeOptions,
  TimingSample,
} from '@dryrun/core';
import type { PyodideAPI } from 'pyodide';
import harnessSource from './harness.py?raw';

/** The subset of a PyProxy callable we use. `callPromising` exists when JSPI is available. */
interface PyCallable {
  (...args: unknown[]): unknown;
  callPromising?: (...args: unknown[]) => Promise<unknown>;
  destroy(): void;
}

type PythonError = { kind: string; message: string; line?: number | null };

/**
 * Typed access to harness.py inside a Pyodide instance. The worker uses it in the browser and
 * tests use it in Node. Every call crosses the boundary as JSON strings.
 */
export class PythonHarness {
  private readonly fns = new Map<string, PyCallable>();

  private constructor(
    private readonly py: PyodideAPI,
    /** Run calls on a separate growable stack (JSPI) when available (ADR 009). */
    readonly jspi: boolean,
  ) {}

  static create(py: PyodideAPI, options: { jspi?: boolean } = {}): PythonHarness {
    py.runPython(harnessSource);
    const jspi =
      options.jspi ?? typeof (WebAssembly as { promising?: unknown }).promising === 'function';
    return new PythonHarness(py, jspi);
  }

  private fn(name: string): PyCallable {
    let f = this.fns.get(name);
    if (!f) {
      // Pyodide types globals.get() as any; harness.py defines these names as functions.
      // eslint-disable-next-line @typescript-eslint/no-unsafe-call
      f = this.py.globals.get(name) as PyCallable;
      this.fns.set(name, f);
    }
    return f;
  }

  private async call(name: string, ...args: unknown[]): Promise<unknown> {
    const f = this.fn(name);
    if (this.jspi && f.callPromising) return f.callPromising(...args);
    return f(...args);
  }

  private async json<T>(name: string, ...args: unknown[]): Promise<T> {
    return JSON.parse((await this.call(name, ...args)) as string) as T;
  }

  get pythonVersion(): string {
    return this.py.runPython('import sys; sys.version.split()[0]') as string;
  }

  async prepare(code: string, entry: DetectedFunction): Promise<PrepareResult> {
    const result = await this.json<{ ok: true } | { ok: false; diagnostics: Diagnostic[] }>(
      'prepare',
      code,
    );
    if (!result.ok) return result;
    try {
      await this.call(
        'select',
        entry.name,
        entry.className ?? '',
        JSON.stringify(entry.params.map((p) => p.type)),
        JSON.stringify(entry.returnType),
      );
    } catch (e) {
      return {
        ok: false,
        diagnostics: [
          { severity: 'error', message: pythonMessage(e), line: entry.line, column: 1 },
        ],
      };
    }
    return { ok: true };
  }

  async run(args: JsonValue[]): Promise<RunResult> {
    const r = await this.json<{
      outcome: RunOutcome | PythonError;
      stdout: string;
      wallMs: number;
    }>('run', JSON.stringify(args));
    return { ...r, outcome: this.outcome(r.outcome) };
  }

  async time(
    inputs: JsonValue[][],
    options: Omit<TimeOptions, 'timeoutMs'>,
  ): Promise<TimingSample[]> {
    const rows = await this.json<
      (
        | { ok: true; seconds: number; samples: number[]; batch: number }
        | { ok: false; error: PythonError }
      )[]
    >(
      'time_inputs',
      JSON.stringify(inputs),
      options.reps,
      options.minBlockSeconds,
      options.budgetSeconds,
    );
    return rows.map((r) => (r.ok ? r : { ok: false, error: this.outcome(r.error) }));
  }

  async countOps(inputs: JsonValue[][]): Promise<OpCountSample[]> {
    const rows = await this.json<
      (
        | { ok: true; ops: number; maxDepth: number }
        | { ok: false; error: PythonError; maxDepth: number }
      )[]
    >('count_inputs', JSON.stringify(inputs));
    return rows.map((r) =>
      r.ok ? r : { ok: false, error: this.outcome(r.error), maxDepth: r.maxDepth },
    );
  }

  async recursionLimit(): Promise<number> {
    return Number(await this.call('recursion_limit'));
  }

  /** Map the harness's error dicts onto the shared RunOutcome type. */
  private outcome(o: RunOutcome | PythonError): RunOutcome {
    if (o.kind === 'ok') return o as RunOutcome;
    const e = o as PythonError;
    const line = e.line ?? undefined;
    const at = line !== undefined ? { line } : {};
    if (e.kind === 'recursion') {
      return { kind: 'recursion', message: e.message, source: 'language-limit', ...at };
    }
    if (e.kind === 'timeout') return { kind: 'timeout', limitMs: 0 };
    return { kind: 'runtime-error', message: e.message, ...at };
  }
}

function pythonMessage(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  // PythonError messages carry the whole traceback; the last line is the useful part.
  const lines = text.trim().split('\n');
  return lines[lines.length - 1] ?? text;
}
