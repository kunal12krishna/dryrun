# @dryrun/runtime-python

Python in the browser. Pyodide (Python 3.14) runs in a Web Worker behind a typed RPC (ADR 004). The main thread uses `PythonRuntime`. The tracer arrives in M3.

## Public API

| Export          | What it does                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PythonRuntime` | Implements `LanguageRuntime`: `load` (real download progress, cached in Cache Storage), `prepare`, `run`, `time`, `countOps`, `probeBrowserStack`. It owns the worker's lifecycle: on a timeout it first sends a `KeyboardInterrupt` through the interrupt buffer, and if that doesn't work within 2 s it replaces the worker. It also replaces the worker if Pyodide dies, re-preparing the last program so callers don't notice. |
| `./harness`     | `PythonHarness`, the Pyodide-side logic (also used by Node tests and the validation suite).                                                                                                                                                                                                                                                                                                                                        |
| `./worker`      | The worker: cached loading, then a lockdown of `fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts`, `indexedDB`, `caches`, `BroadcastChannel` and `postMessage` before user code runs (ADR 003).                                                                                                                                                                                                                               |

## The harness (`src/harness.py`)

- **LeetCode environment:** the usual imports (`Counter`, `deque`, `heappush`, `bisect_left`, `cache`, `inf`, `gcd`, …), plus `ListNode` and `TreeNode`.
- **Conversion:** LeetCode JSON in and out, including linked lists and level-order trees. In-place problems (`-> None`) are judged by the mutated first argument.
- **Fresh state for every call:** a new `Solution` instance and cleared memo caches, as on LeetCode.
- **Timing:** inputs are rebuilt outside the timer, fast calls are batched, and the median is reported.
- **Operation counting** with `sys.monitoring`: lines and backward jumps of user code, plus a cost model for `list.insert/pop/remove/index/count`, `sorted`/`sort`, copies, `str.join` and `heapq`. It also tracks maximum recursion depth.
- **Browser stack safety** (ADR 009):
  - pure-Python `functools.cache`/`lru_cache`, with the recursion limit compensated
  - iterative teardown of lists and trees
  - no `deepcopy`

## Tests

14 unit tests against real Pyodide in Node. 7 browser tests cover running, errors, the network lockdown and loading from cache.

## Limitations

- **Standard library only.** `sortedcontainers` and other packages aren't loaded yet.
- **Op counting can't see bytecode-level work:** `x in list`, slicing, concatenation.
- **Recursion that goes through C code** (generators, `map`, `sorted(key=…)` callbacks) is limited by the browser's stack, as low as about 110 levels in WebKit. The probe measures it, and messages use the measured number.
- **The pure-Python cache** is a constant factor slower on cache hits than CPython's C cache.
