import { loadPyodide } from '../../packages/runtime-python/node_modules/pyodide/pyodide.mjs';
const post = (m) => self.postMessage(m);
const PRELUDE = `
import sys, functools
sys.setrecursionlimit(10**7)
@functools.cache
def memo(n): return 0 if n == 0 else 1 + memo(n - 1)
def py_cache(f):
    store = {}
    def wrapper(*args, **kwargs):
        key = args if not kwargs else (args, tuple(sorted(kwargs.items())))
        try:
            return store[key]
        except KeyError:
            pass
        r = store[key] = f(*args, **kwargs)
        return r
    wrapper.cache_clear = store.clear
    return wrapper
@py_cache
def memo_py(n): return 0 if n == 0 else 1 + memo_py(n - 1)
def gen_rec(n): return 0 if n == 0 else 1 + sum(gen_rec(n - 1) for _ in range(1))
SHAPES = {'memo_c': memo, 'memo_py': memo_py, 'gen': gen_rec}
def lru_probe(kind, n):
    f = SHAPES[kind]
    if hasattr(f, 'cache_clear'): f.cache_clear()
    try:
        f(n); return True
    except RecursionError:
        return False
`;
let py = null;
async function fresh() {
  py = await loadPyodide({ indexURL: '/packages/runtime-python/node_modules/pyodide/' });
  py.runPython(PRELUDE);
}
post({ stage: 'worker up' });
self.onmessage = async () => {
  const out = { jspi: typeof WebAssembly.promising === 'function' };
  try {
    let t = performance.now();
    await fresh();
    out.loadMs = Math.round(performance.now() - t);
    let restarts = 0;
    const attempt = async (kind, n, useJspi) => {
      try {
        const fn = py.globals.get('lru_probe');
        const r = useJspi ? await fn.callPromising(kind, n) : fn(kind, n);
        fn.destroy();
        return r === true;
      } catch (e) {
        restarts++;
        t = performance.now();
        await fresh();
        out.restartMs = Math.round(performance.now() - t);
        return false;
      }
    };
    for (const kind of ['memo_py', 'gen']) for (const useJspi of out.jspi ? [false, true] : [false]) {
      let lo = 10, hi = kind === 'memo_py' ? 300_000 : 20_000;
      while (lo < hi) {
        const mid = Math.floor((lo + hi + 1) / 2);
        if (await attempt(kind, mid, useJspi)) lo = mid; else hi = mid - 1;
      }
      out[`${kind}${useJspi ? '_jspi' : ''}`] = lo;
      post({ stage: kind, jspi: useJspi, depth: lo, restarts });
    }
    out.restarts = restarts;
    // Does a pure-Python DFS still go deep under JSPI?
    py.runPython(`
def dfs(adj, u, p):
    s = u
    for v in adj[u]:
        if v != p: s += dfs(adj, v, u)
    return s
def dfs_probe(n):
    adj = [[] for _ in range(n)]
    for i in range(n - 1): adj[i].append(i + 1); adj[i + 1].append(i)
    return dfs(adj, 0, -1)`);
    const dp = py.globals.get('dfs_probe');
    out.dfs100k = out.jspi ? await dp.callPromising(100000) : dp(100000);
  } catch (e) {
    out.fatal = String((e && e.stack) || e).slice(0, 400);
  }
  post({ done: true, ...out });
};
