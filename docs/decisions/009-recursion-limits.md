# ADR 009: Recursion limits in the browser

**Status:** accepted (Kunal, 2026-12-09) · **Date:** 2026-12-09

## Context

The M0.5 spike found that browsers cap recursion far below LeetCode's native stack. In a worker, a C++ DFS reached about 5 500 frames in Chromium, 8 300 in WebKit and 32 500 in Firefox, against roughly 100 000 natively. Page code can't resize the engine's stack. Running wasm under JSPI (`WebAssembly.promising`), which uses a separate growable stack, roughly triples Chromium's depth. Python in Pyodide is subject to the same engine stack wherever its interpreter recurses in C (for example through `functools.cache`).

## Decision

1. **Use JSPI automatically** when the browser supports it (`typeof WebAssembly.promising === 'function'`) and **fall back silently** when it doesn't. The user never sees a setting.
2. **Measure the limit; don't hardcode it.** When a runtime starts, its worker runs a short probe (a binary search over recursion depth on a realistic DFS shape) under the same execution mode user code will use, JSPI or not. The result is stored as `RecursionLimit { language, maxDepth, jspi }`. Numbers in error messages and UI come from this probe, never from constants.
3. **Explain overflows plainly.** When user code overflows the stack, the error says so and uses the measured number: "Your recursion went deeper than this browser allows (about 15 700 calls here). On LeetCode the limit is much higher, so this may still pass there." It never shows a raw `RangeError` or `RecursionError` as if the code were broken.
4. **Complexity ladder.** For solutions that recurse, the size ladder stops _before_ the measured limit (with a safety margin) instead of crashing into it. The curve is fitted on the points measured, and the result is labelled **"Extrapolated: stopped at the browser's recursion limit"**, along with the largest size actually measured. Any estimate at the constraint maximum is marked as extrapolated too.
5. **Same rules for Python and C++.**

## Consequences

- Each runtime's startup gains a probe step (target under 300 ms). It is shown in the loading progress as "Measuring recursion limit".
- Recursion is detected from the trace's call events (or a cheap depth counter in timing builds), so the ladder knows a solution recurses before choosing sizes.
- The optional local runner, which would lift the limit by using a native stack, is listed under "post-M8 ideas" in the plan.

## Findings in M1 (Python)

Measured in module workers with Pyodide 314.0.8 (Python 3.14):

| Recursion path                                 | Chromium 159          | Firefox 159 | WebKit 27 |
| ---------------------------------------------- | --------------------- | ----------- | --------- |
| Plain Python calls (`def f(n): return f(n-1)`) | > 300 000             | > 300 000   | > 300 000 |
| Through C `functools.cache`                    | 332 (646 with JSPI)   | 676         | **62**    |
| Through our pure-Python `cache`                | > 300 000             | > 300 000   | > 300 000 |
| Through generators (`sum(f(c) for c in …)`)    | 594 (1 258 with JSPI) | 1 323       | 111       |

CPython 3.14 runs Python-to-Python calls without using the native stack. Anything that recurses _through C_ does use it, and overflowing it kills Pyodide (a fatal error, not a `RecursionError`). What we do about it:

1. **`functools.cache` and `lru_cache` are replaced** with pure-Python versions that have the same API (`cache_info`, `cache_clear`, `maxsize`, `typed`). Memoised DFS is everywhere in LeetCode Python. The wrapper adds one Python frame per level, which C's cache doesn't, so the recursion limit is doubled internally once a cache exists, and `sys.getrecursionlimit()` still reports the value the user asked for. Code that passes on CPython doesn't fail here.
2. **Python's own limit is kept** (default 1 000, raised by `sys.setrecursionlimit`), and overflowing it is reported as _Python's_ limit, with the fix.
3. **Generator-style recursion** is probed once per browser and Pyodide version, in a throwaway worker, because the probe crashes Pyodide on purpose. The result is cached in `localStorage`, and later crashes are explained with it.
4. **Linked lists and trees are torn down iteratively.** CPython frees a chain of nodes recursively in C, so dropping a 20 000-node `ListNode` list crashed Pyodide. The harness unlinks every list and tree it handles (arguments, copies, results) before releasing them, and builds fresh inputs from JSON instead of `copy.deepcopy`, which also recurses in C.
5. A crash that still happens replaces the worker, re-prepares the program, and is reported as the browser's recursion limit. The complexity ladder stops at the last good size.
