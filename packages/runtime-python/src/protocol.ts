import type {
  AssetManifest,
  JsonValue,
  LoadProgress,
  MethodSpec,
  OpCountSample,
  PrepareRequest,
  PrepareResult,
  RunResult,
  RuntimeInfo,
  TimeOptions,
  TimingSample,
} from '@dryrun/core';

/** Messages between the main thread and the Python worker (ADR 004). */
export type PythonApi = {
  load: MethodSpec<
    { baseUrl: string; manifest: AssetManifest; interrupt: SharedArrayBuffer | null },
    RuntimeInfo,
    LoadProgress
  >;
  prepare: MethodSpec<PrepareRequest, PrepareResult>;
  run: MethodSpec<{ args: JsonValue[] }, RunResult>;
  time: MethodSpec<
    { inputs: JsonValue[][]; options: Omit<TimeOptions, 'timeoutMs'> },
    TimingSample[]
  >;
  countOps: MethodSpec<{ inputs: JsonValue[][] }, OpCountSample[]>;
  /**
   * Measure how deep recursion through C code (generators, C callbacks) can go before the
   * browser's stack overflows. Crashes Pyodide on purpose, so it runs in its own worker.
   */
  probeStack: MethodSpec<
    { baseUrl: string; manifest: AssetManifest },
    { depth: number; jspi: boolean },
    { tried: number; ok: boolean }
  >;
};

/** Error name the worker uses when Pyodide has died and the worker must be replaced. */
export const FATAL_ERROR = 'PyodideFatalError';
