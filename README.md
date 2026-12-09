# Dryrun

**Stockfish for DSA.** Chess-style analysis for data-structures-and-algorithms solutions in C++ and Python. Everything runs in your browser: your code never leaves your machine, and the app costs nothing to run.

| Tool           | Chess analogy  | What it does                                                                                                                                 | Status                        |
| -------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| **Approach**   | opening book   | Reads the constraints and wording, then gives a hint ladder: time budget → likely patterns → why → a skeleton                                | M6 (constraint parsing in M1) |
| **Complexity** | eval bar       | Times your code on growing inputs (worst input shape at each size), fits the curve, and reports the real Big-O against the constraint budget | Python in M1, C++ in M2       |
| **Debug**      | blunder finder | Stress-tests your code against a brute force, shrinks the failing input, and finds the first step where your logic diverges                  | M5                            |
| **Animate**    | game replay    | Replays your solution as a captioned animation: pointers, windows, DP tables, recursion trees                                                | Python in M3, C++ in M4       |

> **Current milestone: M0 (skeleton).** The app shell, editor, command palette, CI and security headers work. The four tools above are not built yet. The app labels every unbuilt feature with the milestone that brings it and never shows placeholder results. See the [plan](docs/plan.md).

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
| ⌘↵ / Ctrl+Enter    | Run examples (from M1)                |
| ?                  | Shortcut list                         |
| Space, ← →, [ ], F | Playback on the Animate tab (from M3) |

## Decisions

Design decisions are recorded as short ADRs in [`docs/decisions`](docs/decisions). The original brief is in [`docs/spec.md`](docs/spec.md), and the plan, risks and milestones are in [`docs/plan.md`](docs/plan.md).

## License

[MIT](LICENSE)
