/// <reference lib="webworker" />
import {
  ensureAssets,
  expose,
  installCachedFetch,
  pruneOldCaches,
  type RpcEndpoint,
} from '@dryrun/core';
import { loadPyodide, type PyodideAPI } from 'pyodide';
import { PythonHarness } from './harness';
import { FATAL_ERROR, type PythonApi } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

// Keep private handles for RPC before anything else runs, then take the public ones away
// (lockDown) so user code can't forge replies to the page or reach the network.
const post = self.postMessage.bind(self);
const listen = self.addEventListener.bind(self);
const unlisten = self.removeEventListener.bind(self);
const endpoint: RpcEndpoint = {
  postMessage: (message, transfer) => post(message, transfer),
  addEventListener: (_type, listener) => listen('message', listener),
  removeEventListener: (_type, listener) => unlisten('message', listener),
};

function lockDown(): void {
  const blocked = (name: string) => () => {
    throw new Error(`${name} isn't available to solution code.`);
  };
  for (const name of [
    'fetch',
    'XMLHttpRequest',
    'WebSocket',
    'EventSource',
    'importScripts',
    'BroadcastChannel',
  ]) {
    Object.defineProperty(self, name, {
      value: blocked(name),
      configurable: false,
      writable: false,
    });
  }
  for (const name of ['indexedDB', 'caches']) {
    Object.defineProperty(self, name, { get: blocked(name), configurable: false });
  }
  Object.defineProperty(self, 'postMessage', {
    value: () => undefined,
    configurable: false,
    writable: false,
  });
}

let py: PyodideAPI | null = null;
let harness: PythonHarness | null = null;
let version = '';

function isFatal(e: unknown): boolean {
  const text = String(e instanceof Error ? `${e.name} ${e.message}` : e);
  return (
    /fatally failed|pyodide_fatal_error|Maximum call stack size exceeded|too much recursion/i.test(
      text,
    ) ||
    (py as { _api?: { fatal_error_occurred?: boolean } } | null)?._api?.fatal_error_occurred ===
      true
  );
}

/** Run a harness call; if Pyodide died, report it so the main thread replaces this worker. */
async function guarded<T>(work: (h: PythonHarness) => Promise<T>): Promise<T> {
  if (!harness) throw new Error('Python is not loaded.');
  try {
    return await work(harness);
  } catch (e) {
    if (isFatal(e)) {
      const err = new Error(String(e instanceof Error ? e.message : e).slice(0, 300));
      err.name = FATAL_ERROR;
      throw err;
    }
    throw e;
  }
}

async function startPyodide(
  baseUrl: string,
  manifest: Parameters<typeof installCachedFetch>[1],
): Promise<PyodideAPI> {
  const restore = installCachedFetch(baseUrl, manifest);
  try {
    return await loadPyodide({
      indexURL: baseUrl,
      stdout: () => undefined,
      stderr: () => undefined,
    });
  } finally {
    restore();
  }
}

expose<PythonApi>(endpoint, {
  async load({ baseUrl, manifest, interrupt }, ctx) {
    await pruneOldCaches(manifest);
    await ensureAssets(baseUrl, manifest, (p) => ctx.emit(p), 'Downloading Python');
    const total = manifest.files.reduce((s, f) => s + f.bytes, 0);
    ctx.emit({ stage: 'Starting Python', loadedBytes: total, totalBytes: total });
    py = await startPyodide(baseUrl, manifest);
    if (interrupt) py.setInterruptBuffer(new Int32Array(interrupt));
    harness = PythonHarness.create(py);
    version = harness.pythonVersion;
    lockDown();
    return {
      version: `Python ${version} (Pyodide ${manifest.version})`,
      recursion: { languageLimit: await harness.recursionLimit(), jspi: harness.jspi },
    };
  },
  prepare: (req) => guarded((h) => h.prepare(req.code, req.entry)),
  run: ({ args }) => guarded((h) => h.run(args)),
  time: ({ inputs, options }) => guarded((h) => h.time(inputs, options)),
  countOps: ({ inputs }) => guarded((h) => h.countOps(inputs)),

  async probeStack({ baseUrl, manifest }, ctx) {
    // This probe crashes Pyodide on purpose; keep its fatal-error reports out of the console.
    const originalError = console.error;
    console.error = (...args: unknown[]) => {
      const text = args.map(String).join(' ');
      if (!/fatal error|Maximum call stack|too much recursion|Pyodide/i.test(text))
        originalError(...args);
    };
    // A generator-recursion probe, run under the same mode (JSPI or not) as user code.
    const PROBE = `
import sys
sys.setrecursionlimit(10**7)
def g(n): return 0 if n == 0 else 1 + sum(g(n - 1) for _ in range(1))
def probe(n):
    try:
        g(n); return True
    except RecursionError:
        return False
`;
    let local: PyodideAPI | null = null;
    let tried = 0;
    const jspi = typeof (WebAssembly as { promising?: unknown }).promising === 'function';
    const attempt = async (n: number): Promise<boolean> => {
      tried++;
      try {
        if (!local) {
          local = await startPyodide(baseUrl, manifest);
          local.runPython(PROBE);
        }
        // Pyodide types globals.get() as any; PROBE defines `probe` as a function.
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call
        const fn = local.globals.get('probe') as ((n: number) => boolean) & {
          callPromising?: (n: number) => Promise<boolean>;
          destroy(): void;
        };
        const ok = jspi && fn.callPromising ? await fn.callPromising(n) : fn(n);
        fn.destroy();
        ctx.emit({ tried, ok: ok });
        return ok;
      } catch {
        local = null; // Pyodide died; the next attempt starts a fresh one
        ctx.emit({ tried, ok: false });
        return false;
      }
    };
    // Exponential search, then a short binary search: about 10 attempts, a few crashes.
    let lo = 0;
    let hi = 64;
    while (hi <= 1 << 16 && (await attempt(hi))) {
      lo = hi;
      hi *= 2;
    }
    for (let i = 0; i < 5 && hi - lo > Math.max(8, lo / 16); i++) {
      const mid = Math.floor((lo + hi) / 2);
      if (await attempt(mid)) lo = mid;
      else hi = mid;
    }
    return { depth: lo, jspi };
  },
});
