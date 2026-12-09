# Dryrun

**Stockfish for DSA.** Chess-style analysis for data-structures-and-algorithms solutions in C++ and Python. Everything runs in your browser: your code never leaves your machine, and the app costs nothing to run.

| Tool           | Chess analogy  | What it does                                                                                                                                 | Status                        |
| -------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| **Approach**   | opening book   | Reads the constraints and wording, then gives a hint ladder: time budget → likely patterns → why → a skeleton                                | M6 (constraint parsing in M1) |
| **Complexity** | eval bar       | Times your code on growing inputs (worst input shape at each size), fits the curve, and reports the real Big-O against the constraint budget | Python in M1, C++ in M2       |
| **Debug**      | blunder finder | Stress-tests your code against a brute force, shrinks the failing input, and finds the first step where your logic diverges                  | M5                            |
| **Animate**    | game replay    | Replays your solution as a captioned animation: pointers, windows, DP tables, recursion trees                                                | Python in M3, C++ in M4       |

> **Current milestone: M1 (Python runtime and complexity detector).** Paste a problem or load a sample, run its examples in Python, and get your solution's measured Big-O checked against the constraints. C++ arrives in M2. Every feature not built yet is labelled with the milestone that brings it, and the app never shows placeholder results. See the [plan](docs/plan.md).

Live demo: _coming with the first Vercel deploy._

## Architecture

```mermaid
flowchart LR
  subgraph Main thread
    UI[React shell<br/>CodeMirror · Zustand · SVG renderer]
  end
  subgraph Workers
    PY[Python<br/>Pyodide]
    CC[C++ compile<br/>clang → wasm]
    CR[C++ run<br/>WASI]
    TS[Parse<br/>tree-sitter]
    AN[Analysis<br/>fitting · alignment · animator]
  end
  UI <-->|typed RPC| PY & CC & TS & AN
  CC -->|wasm module| CR
  PY & CR -->|trace / timings| AN
  AN -->|VisualSpec · Timeline| UI
```

The main thread only renders. Code execution, compilation, parsing and analysis all happen in Web Workers, which talk to the UI over a small typed RPC layer ([ADR 004](docs/decisions/004-worker-topology-and-rpc.md)). The site is cross-origin isolated and self-hosts every asset. Its Content Security Policy restricts network requests to the site's own origin, so code running in a worker cannot send data anywhere else ([ADR 003](docs/decisions/003-cross-origin-isolation-and-self-hosting.md)).

| Package                                     | Purpose                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------- |
| [`apps/web`](apps/web)                      | The React app (Vite)                                                      |
| [`core`](packages/core)                     | Shared types, the language-runtime contract, typed worker RPC, `APP_NAME` |
| [`lang`](packages/lang)                     | Tree-sitter parsing: signatures, entry points, parameter types            |
| [`gen`](packages/gen)                       | Input generators and shrinkers                                            |
| [`runtime-python`](packages/runtime-python) | Pyodide worker: run, time, trace                                          |
| [`runtime-cpp`](packages/runtime-cpp)       | clang→wasm workers: compile, run, time, instrument                        |
| [`complexity`](packages/complexity)         | Size ladder, curve fitting, budget comparison                             |
| [`stress`](packages/stress)                 | Random testing, comparators, shrinking                                    |
| [`trace-align`](packages/trace-align)       | Finding where two traces diverge                                          |
| [`animator`](packages/animator)             | Trace → roles → key moments → captions → timeline                         |
| [`renderer`](packages/renderer)             | SVG primitives and the tween engine                                       |
| [`approach`](packages/approach)             | Constraint parser, signals, classifier inference, hint ladder             |
| [`storage`](packages/storage)               | Storage adapter, IndexedDB, share-link codec                              |

## How it works: Complexity

1. **Read the problem.** Constraints like `1 <= nums.length <= 5 * 10^4` are parsed (powers, superscripts, chains, aliases, symbolic bounds like `k <= nums.length`) into a budget. 5·10⁴ elements allow about O(n log n).
2. **Read the code.** Tree-sitter finds the entry point (`Solution.sortArray`) and its parameter types, off the main thread.
3. **Generate inputs.** The parameter that grows with n gets LeetCode-format inputs within the constraint ranges. Preconditions such as "sorted" and "distinct", string alphabets and grid characters are read from the statement.
4. **Find the worst shape.** Random, sorted, reversed, all-equal and few-distinct inputs (or random, line-shaped and balanced trees) are measured at a mid size, and the slowest is kept. A first-element-pivot quicksort is only quadratic on sorted input.
5. **Climb the size ladder.** Sizes grow geometrically up to the constraint maximum. Each size is timed (5 repetitions, median, inputs rebuilt outside the timer, a fresh `Solution` and cold caches per call) or operation-counted with `sys.monitoring`. Climbing stops early, and the result is labelled _extrapolated_, when a call would take over 2 s, the 30 s budget would run out, or the recursion would pass the limit.
6. **Fit and judge.** Nine growth models are fitted, with weighted least squares on relative error, ranked by AICc, and given a confidence. Close neighbours are reported as "can't rule out". The verdict is compared with the budget and extrapolated to the constraint maximum.

### Benchmarks

Complexity detector on 36 Python reference functions ([fixtures](packages/complexity/fixtures/python), run in CI):

| Expected class  | Operation count | Time                                   |
| --------------- | --------------- | -------------------------------------- |
| O(1)            | 1/1             | 0/1 (inconclusive: 0.2 µs calls)       |
| O(log n)        | 2/2             | 2/2                                    |
| O(n)            | 14/14           | 11/14                                  |
| O(n log n)      | 4/4             | 3/4                                    |
| O(n²)           | 9/10            | 10/10                                  |
| O(n² log n)     | 1/1             | 1/1                                    |
| O(n³)           | 2/2             | 2/2                                    |
| O(2ⁿ)           | 2/2             | 2/2                                    |
| **Total exact** | **97.2%**       | **86.1%** (91.7% within the tie group) |

Operation counting misses `x in list` (it's a bytecode, not a call). Timing catches it, but can be a log factor off. See [ADR 006](docs/decisions/006-complexity-fitting.md).

Python runtime: Pyodide 314.0.8 (Python 3.14), 13.4 MB raw (the 9.6 MB wasm is 3.6 MB gzipped). It loads only when you first run Python, then comes from the browser's cache. On a local machine it starts in about 1.2 s.

### Honest limitations (M1)

- **Recursion through C code is shallow in browsers.** Plain Python recursion goes past 300 000 calls. `functools.cache` is replaced with a pure-Python version so memoised recursion does too. Recursion through generators stops at about 110 to 1 300 levels, depending on the browser. The limit is measured per browser and explained when hit ([ADR 009](docs/decisions/009-recursion-limits.md)).
- One parameter grows at a time; there is no O(n·m) analysis yet.
- Only the standard library is available (no `sortedcontainers` yet).
- Examples are compared exactly (floats within 1e-5). Results with the same items in a different order are flagged, not failed. Choosing a comparator arrives in M5.

## Run it locally

Requires Node 24 and corepack.

```bash
corepack enable pnpm   # if you don't have pnpm 10 yet
pnpm install
pnpm dev               # http://localhost:5173
```

## Tests

```bash
pnpm lint && pnpm typecheck   # ESLint (strict, type-aware) and TypeScript strict
pnpm test                     # Vitest unit tests
pnpm build && pnpm e2e        # Playwright against the production build and headers
pnpm check                    # everything CI runs, in order
```

CI runs lint, the format check, typecheck, unit tests, the build and e2e on every push and pull request.

## Keyboard

| Keys               | Action                                |
| ------------------ | ------------------------------------- |
| ⌘K / Ctrl+K        | Command palette                       |
| ⌘↵ / Ctrl+Enter    | Run examples                          |
| ?                  | Shortcut list                         |
| Space, ← →, [ ], F | Playback on the Animate tab (from M3) |

## Decisions

Design decisions are recorded as short ADRs in [`docs/decisions`](docs/decisions). The original brief is in [`docs/spec.md`](docs/spec.md), and the plan, risks and milestones are in [`docs/plan.md`](docs/plan.md).

## License

[MIT](LICENSE)
