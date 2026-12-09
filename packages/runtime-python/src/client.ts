import {
  createClient,
  RpcError,
  type AssetManifest,
  type JsonValue,
  type LanguageRuntime,
  type LoadProgress,
  type OpCountSample,
  type PrepareRequest,
  type PrepareResult,
  type RpcClient,
  type RunOutcome,
  type RunResult,
  type RuntimeInfo,
  type TimeOptions,
  type TimingSample,
} from '@dryrun/core';
import { FATAL_ERROR, type PythonApi } from './protocol';

export interface PythonRuntimeOptions {
  /** Directory serving the Pyodide files and `manifest.json`, ending in `/`. */
  baseUrl: string;
  createWorker: () => Worker;
  /** Grace period after the interrupt before the worker is terminated. */
  hardKillGraceMs?: number;
}

const SIGINT = 2;
const PROBE_KEY = 'dryrun:python-stack-probe';

/**
 * The Python runtime as the app sees it. Owns the worker's lifecycle: loads lazily, interrupts
 * runaway code (KeyboardInterrupt), terminates and replaces the worker when that isn't enough or
 * when Pyodide dies, and re-prepares the last program so callers don't notice the restart.
 */
export class PythonRuntime implements LanguageRuntime {
  readonly language = 'python' as const;
  private worker: Worker | null = null;
  private client: RpcClient<PythonApi> | null = null;
  private interrupt: Int32Array | null = null;
  private loading: Promise<RuntimeInfo> | null = null;
  private manifest: AssetManifest | null = null;
  private lastPrepare: PrepareRequest | null = null;
  private info: RuntimeInfo | null = null;
  private progressListeners = new Set<(p: LoadProgress) => void>();
  /** Bumped every time the worker is replaced, so stale timers don't kill a new worker. */
  private generation = 0;

  constructor(private readonly options: PythonRuntimeOptions) {}

  get loaded(): boolean {
    return this.info !== null && this.client !== null;
  }

  load(onProgress: (p: LoadProgress) => void): Promise<RuntimeInfo> {
    this.progressListeners.add(onProgress);
    this.loading ??= this.start().finally(() => this.progressListeners.clear());
    return this.loading;
  }

  private async fetchManifest(): Promise<AssetManifest> {
    this.manifest ??= (await (
      await fetch(new URL('manifest.json', this.options.baseUrl))
    ).json()) as AssetManifest;
    return this.manifest;
  }

  private async start(): Promise<RuntimeInfo> {
    const manifest = await this.fetchManifest();
    this.generation++;
    this.worker = this.options.createWorker();
    this.client = createClient<PythonApi>(this.worker);
    const sab =
      typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated
        ? new SharedArrayBuffer(4)
        : null;
    this.interrupt = sab ? new Int32Array(sab) : null;
    const info = await this.client.call(
      'load',
      { baseUrl: this.options.baseUrl, manifest, interrupt: sab },
      { onEvent: (p) => this.progressListeners.forEach((l) => l(p)) },
    );
    const stack = readCachedProbe(manifest.version);
    this.info = {
      ...info,
      recursion: {
        ...info.recursion,
        ...(stack !== undefined ? { browserStackDepth: stack } : {}),
      },
    };
    if (this.lastPrepare) await this.client.call('prepare', this.lastPrepare);
    return this.info;
  }

  /** Replace the worker. The next call reloads Pyodide (from cache) and re-prepares. */
  private restart(): void {
    this.generation++;
    this.client?.dispose('The Python runtime restarted.');
    this.worker?.terminate();
    this.worker = null;
    this.client = null;
    this.loading = null;
    this.info = null;
  }

  private async ready(): Promise<RpcClient<PythonApi>> {
    if (!this.loading) this.loading = this.start();
    await this.loading;
    if (!this.client) throw new Error('Python runtime is not available.');
    return this.client;
  }

  get runtimeInfo(): RuntimeInfo | null {
    return this.info;
  }

  async prepare(request: PrepareRequest): Promise<PrepareResult> {
    this.lastPrepare = request;
    const client = await this.ready();
    return client.call('prepare', request);
  }

  /**
   * Call the worker with a deadline: at `timeoutMs` Python gets a KeyboardInterrupt; if it still
   * hasn't answered after the grace period, the worker is replaced. `onFail` turns a timeout or
   * crash into the method's normal result type, so callers always get an answer.
   */
  private async guarded<K extends 'run' | 'time' | 'countOps'>(
    method: K,
    params: PythonApi[K]['params'],
    timeoutMs: number,
    onFail: (outcome: RunOutcome) => PythonApi[K]['result'],
  ): Promise<PythonApi[K]['result']> {
    const client = await this.ready();
    const generation = this.generation;
    if (this.interrupt) Atomics.store(this.interrupt, 0, 0);
    const grace = this.options.hardKillGraceMs ?? 2000;
    // An object, not a let: the timer callback writes it, and TypeScript can't see that.
    const state = { killed: false };
    const soft = setTimeout(() => {
      if (this.interrupt && generation === this.generation)
        Atomics.store(this.interrupt, 0, SIGINT);
    }, timeoutMs);
    const hard = setTimeout(() => {
      if (generation !== this.generation) return;
      state.killed = true;
      this.restart();
    }, timeoutMs + grace);
    try {
      return await client.call(method, params);
    } catch (e) {
      if (state.killed) return onFail({ kind: 'timeout', limitMs: timeoutMs });
      if (e instanceof RpcError && e.remoteName === FATAL_ERROR) {
        this.restart();
        const stackOverflow = /call stack|recursion/i.test(e.message);
        return onFail(
          stackOverflow
            ? {
                kind: 'recursion',
                source: 'browser-stack',
                message: 'The recursion went deeper than this browser allows.',
                ...(this.lastStackDepth() !== undefined
                  ? { limit: this.lastStackDepth() as number }
                  : {}),
              }
            : { kind: 'crashed', message: e.message },
        );
      }
      throw e;
    } finally {
      clearTimeout(soft);
      clearTimeout(hard);
    }
  }

  private lastStackDepth(): number | undefined {
    return this.manifest ? readCachedProbe(this.manifest.version) : undefined;
  }

  run(args: JsonValue[], options: { timeoutMs: number }): Promise<RunResult> {
    return this.guarded('run', { args }, options.timeoutMs, (outcome) => ({
      outcome:
        outcome.kind === 'timeout' ? { kind: 'timeout', limitMs: options.timeoutMs } : outcome,
      stdout: '',
      wallMs: options.timeoutMs,
    })).then((r) =>
      r.outcome.kind === 'timeout'
        ? { ...r, outcome: { kind: 'timeout', limitMs: options.timeoutMs } }
        : r,
    );
  }

  time(inputs: JsonValue[][], options: TimeOptions): Promise<TimingSample[]> {
    const { timeoutMs, ...rest } = options;
    return this.guarded('time', { inputs, options: rest }, timeoutMs, (error) => [
      { ok: false, error },
    ]);
  }

  countOps(inputs: JsonValue[][], options: { timeoutMs: number }): Promise<OpCountSample[]> {
    return this.guarded('countOps', { inputs }, options.timeoutMs, (error) => [
      { ok: false, error, maxDepth: 0 },
    ]);
  }

  /**
   * Measure the browser's stack depth for recursion through C code, once per browser and
   * Pyodide version, in a throwaway worker (the probe crashes Pyodide on purpose).
   */
  async probeBrowserStack(createProbeWorker: () => Worker): Promise<number> {
    const manifest = await this.fetchManifest();
    const cached = readCachedProbe(manifest.version);
    if (cached !== undefined) return cached;
    const worker = createProbeWorker();
    const client = createClient<PythonApi>(worker);
    try {
      const { depth } = await client.call('probeStack', {
        baseUrl: this.options.baseUrl,
        manifest,
      });
      writeCachedProbe(manifest.version, depth);
      if (this.info)
        this.info = {
          ...this.info,
          recursion: { ...this.info.recursion, browserStackDepth: depth },
        };
      return depth;
    } finally {
      client.dispose();
      worker.terminate();
    }
  }

  dispose(): void {
    this.restart();
  }
}

function probeKey(version: string): string {
  const jspi = typeof (WebAssembly as { promising?: unknown }).promising === 'function';
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  return `${PROBE_KEY}|${version}|${jspi ? 'jspi' : 'sync'}|${ua}`;
}

function readCachedProbe(version: string): number | undefined {
  try {
    if (typeof localStorage === 'undefined') return undefined;
    const v = localStorage.getItem(probeKey(version));
    return v ? Number(v) : undefined;
  } catch {
    return undefined;
  }
}

function writeCachedProbe(version: string, depth: number): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(probeKey(version), String(depth));
  } catch {
    // Storage may be unavailable (private mode); the probe just runs again next time.
  }
}
