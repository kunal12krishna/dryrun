# Dryrun: Plan v1

> Status: **approved 2026-12-09.** Source spec: `docs/spec.md` (the original brief, saved word for word).
> Name: everything reads `APP_NAME` from `packages/core/src/brand.ts`, so renaming later is a one-line change.

## Decisions log

**Kunal's answers (2026-12-09):**

1. Changes 4.1–4.11 are approved, **except anything that drops C++ support, drops any of the four features, or adds a paid service**. Any such change must be listed and wait for Kunal. None of 4.1–4.11 does. The closest is 4.9: if LeetCode's terms forbid fetching, _link import_ would wait for the extension. Link import isn't one of the four features and paste stays fully supported, but if it comes to that I'll still raise it before cutting.
2. Public GitHub repo, created with `gh`. Kunal handles `gh auth login` / `vercel login` when told.
3. `ml/` is pinned to Python 3.11 with `uv`.
4. License: MIT.
5. LeetCode fetch per 4.9, on four conditions: cache results, fetch only the public statement, rate-limit, and always fall back to paste.
6. Kunal reviews the LeetCode-style evaluation set. **Deliverable (M6):** labels pre-filled for all ~80 problems in a review file with _problem, label, confidence_, sorted lowest-confidence first.

**M0.5 C++ spike (2026-12-09):** in-browser compilation passes the kill criterion. Proposed: YoWASP clang 22 with the wasi-sdk-34 exception-enabled sysroot, ≈ 28 MB gzip, 0.4–1.6 s per compile. See [ADR 001](decisions/001-cpp-runtime.md), _awaiting Kunal's sign-off_. New limitation found: browsers cap recursion depth at about 5.5k (Chromium) to 32k (Firefox) frames, well below LeetCode's.

**Recursion limits (2026-12-09):** [ADR 009](decisions/009-recursion-limits.md). JSPI is used automatically where supported. The real limit is probed at runtime startup, the complexity ladder stops before it and labels results as extrapolated, and the same applies to Python and C++. No local runner in v1.

**M1 done (2026-12-09):** the Python runtime, paste mode, constraint parser and budget, generators, complexity detector (both views) and samples. Findings: [ADR 006](decisions/006-complexity-fitting.md) (fitting and accuracy) and [ADR 009](decisions/009-recursion-limits.md) (C-level recursion in Pyodide, linked-list teardown). Not done in M1, and flagged: a Vercel deploy (waiting for `vercel login`) and graph input generators (with the graph samples).

**Toolchain deviations found in M0** (none changes the stack):

- **pnpm 10.34**, not 12. The pnpm 12 package uses a layout that Node 24's corepack (0.34) can't launch. pnpm 10 is the newest major corepack runs. Revisit when corepack catches up.
- **TypeScript 6.0**, not 7. TS 7 is the native (Go) compiler, and typescript-eslint supports TS up to 6.0.x.
- **React 18.3** as the spec says, though React 19 is current.

---

## 0. TL;DR

- I understand the product as four tools around one shared engine. The engine is **run user code in a worker, then get a trace, a timing or an output back**. The four tools are Approach, Complexity, Why-wrong and Animator, and they all depend on that engine. Most of the risk is in the engine, not the UI.
- **The three biggest risks:** (1) compiling C++ in the browser, (2) complexity verdicts that are wrong or noisy in a browser, (3) the classifier's labels and the data it trains on not matching LeetCode. I give a mitigation and a fallback for each in §3.
- **I'm proposing 11 changes to the spec (§4).** The ones that matter most:
  - Move the C++ spike to right after M0, since it decides headers, hosting and worker design.
  - Change the trace format to a heap-and-references model so cyclic linked lists don't hang the serialiser.
  - Pull the constraint parser into M1, because the complexity detector needs it.
  - Run the complexity check in CI in a deterministic mode so CI doesn't flake.
  - Be honest that about 6 of the 20 pattern labels can't be learned from Codeforces tags.
- **I need your answers on 6 questions (§7)** before M0: GitHub and Vercel setup, the Python version for `ml/`, the license, the LeetCode-fetch stance, and the proposed changes.

---

## 1. My understanding of the product

You paste a problem and write a solution, and Dryrun gives you four views of it. Each one uses real execution and never claims more than it measured.

| Feature    | Chess analogy  | What it really does                                                                                                                                     | Gets its truth from                                     |
| ---------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Approach   | opening book   | Constraint maths → complexity budget; text signals plus a trained classifier → pattern guesses; a hint ladder you reveal one level at a time            | Deterministic rules plus a model with metrics we report |
| Complexity | eval bar       | Generates inputs, times the solution across a ladder of sizes (worst input shape at each size), fits growth curves, compares the result with the budget | Wall-clock time and/or operation counts                 |
| Why-wrong  | blunder finder | Stress tests against your brute force, shrinks the failing input, traces both solutions and finds where they first diverge                              | Two real executions compared with each other            |
| Animator   | game replay    | Trace → infer data-structure roles → pick key moments → captioned SVG timeline, synced to the editor                                                    | One real trace                                          |

**Shape of the system:** the main thread only renders. Everything that executes or does heavy work runs in Web Workers:

```mermaid
flowchart LR
  UI[Main thread: React UI, Zustand, SVG renderer] <-->|typed RPC| AN[Analysis worker: fitting, trace-align, animator pipeline]
  UI <-->|typed RPC| PY[Python worker: Pyodide exec / trace / time]
  UI <-->|typed RPC| CC[C++ compile worker: clang to wasm]
  CC -->|wasm module| CR[C++ run worker: WASI shim exec / trace / time]
  UI <-->|typed RPC| TS[Parse worker: web-tree-sitter for signatures + instrumentation]
  PY & CR -->|Trace / RunResult / TimingSample| AN
```

The **language-runtime contract** in `packages/core` is the most important interface in the repo. Every feature talks to this contract and never to a specific language:

```ts
interface LanguageRuntime {
  load(onProgress: (p: LoadProgress) => void): Promise<void>;
  prepare(sol: Solution): Promise<Prepared | Diagnostics>; // C++: compile (plain + instrumented); Py: syntax check + entry detection
  run(p: Prepared, args: JsonValue[], o: RunOpts): Promise<RunResult>;
  trace(p: Prepared, args: JsonValue[], o: TraceOpts): Promise<Trace>;
  time(p: Prepared, batch: JsonValue[][], o: TimeOpts): Promise<TimingSample[]>;
  countOps(p: Prepared, batch: JsonValue[][]): Promise<OpCountSample[]>;
}
```

Inputs and outputs everywhere are **LeetCode-format JSON**: arrays, `ListNode` as `[1,2,3]`, `TreeNode` as level-order with `null`. That format is what makes it possible to compare outputs across languages, generate inputs once for both, and run examples straight from the statement.

---

## 2. Risks, ranked

### R1. C++ in the browser (high)

- **What could go wrong:**
  - No maintained clang→WASM toolchain compiles typical CP code quickly with an acceptable download size.
  - `<bits/stdc++.h>` is a libstdc++ header. In-browser toolchains use libc++ (wasi-sdk), which doesn't have it.
  - Exceptions might not be supported in the wasi libc++ build.
  - Parsing all of the standard headers on every compile could take several seconds.
- **Mitigation:**
  - Run the spike early (§4.1).
  - Ship our own `bits/stdc++.h` shim that includes every standard header.
  - Precompile that header (PCH) with the same clang that ships, so the user's file is the only thing parsed on each compile.
  - Cache the toolchain and sysroot in Cache Storage.
  - Run with libc++ hardening (`_LIBCPP_HARDENING_MODE_DEBUG`) in the trace and stress builds, so `v[n]` out of bounds becomes a real error instead of silently reading garbage. WASM doesn't segfault the way native code does, so without hardening those bugs would go unnoticed.
  - Set a large wasm stack size so deep DFS recursion behaves as it would on LeetCode.
- **Candidates to test in the spike** (I'll confirm each is still maintained, since my information may be out of date): YoWASP `@yowasp/clang` (a WASI build of upstream LLVM), Wasmer's clang package through `@wasmer/sdk`, and binji's `wasm-clang` (old and probably unmaintained, kept only as a baseline). I won't consider C++ interpreters like JSCPP: they aren't real C++, and the hard constraints rule out faking it.
- **Kill criterion:** if no candidate compiles the 10-file CP test corpus in under ~5 s per file after warm-up, with a first download under ~60 MB compressed, we ship the **optional local runner** (`pnpm dryrun-local`, using system clang/g++, off by default). You have Apple clang 21 installed, so that path is testable today.

### R2. Complexity verdicts that are confidently wrong (high, because it's a credibility risk)

- **What could go wrong:**
  - Browser timers are coarsened: about 5 µs with cross-origin isolation, and worse without it.
  - Background noise, GC pauses and wasm JIT tier-up skew the timings.
  - Pyodide is slow, so Python O(n²) hits the 2 s cap at small n and leaves too few points.
  - _n_ vs _n log n_ and _n²_ vs _n² log n_ are hard to tell apart over a range of about 2¹⁰.
  - Solutions that mutate their input (in-place sort) make later repetitions run on different data.
  - Python built-ins hide real work from operation counts: `x in lst` or `lst.insert(0, x)` counts as one line but is O(n) in C.
- **Mitigation:** see §4.4. Concretely:
  - Enable cross-origin isolation.
  - Deep-copy inputs outside the timed region.
  - Batch calls at small n until each measurement takes ≥ 5 ms.
  - Use weighted least squares (relative error).
  - Report "tie groups" such as `O(n log n), can't rule out O(n)` instead of forcing a single answer.
  - Keep a time budget for the whole analysis.
  - Label op-count mode honestly ("counts your code's steps, not work inside built-ins / STL").

### R3. The classifier's labels and data don't fit the job (high, for the Approach engine's credibility)

- **What could go wrong:**
  - Codeforces tags don't cover sliding-window, prefix-sums, monotonic-stack, heap, segment-tree/BIT or the DP subtypes.
  - CF's `hashing` tag means _string hashing_, not hash maps.
  - CF statements are long stories ("Vasya has n apples…") while LeetCode statements are terse, so a good held-out score on CF may not carry over to LeetCode.
  - The same problem appears in both Div1 and Div2 contests, which leaks test data into training if splits are random.
- **Mitigation:** see §4.6.
  - Split labels into _learned_ and _rule-only_.
  - Split by contest and remove near-duplicates.
  - Add a small hand-written, LeetCode-style evaluation set (our own paraphrases, never copied statements) and report its score separately.
  - Calibrate the confidences and explain in the UI that they're independent per pattern, so they don't sum to 100%.

### R4. Trace size and serialisation (medium)

- **What could go wrong:**
  - Copying every local at every step costs O(steps × data).
  - Python aliasing (two names, one list) would show up as two separate arrays.
  - **A linked list with a cycle (LC 141/142) makes a naive "follow `.next`" serialiser loop forever.**
- **Mitigation:** a heap-and-references trace format with diffs and periodic checkpoints (§4.2), plus caps on the size of each object.

### R5. Role inference picks the wrong visual (medium)

- **Mitigation:**
  - Use conservative defaults: if unsure, show the value in a variable watch rather than guessing a structure.
  - Test against a fixture corpus.
  - Let the user override any role.
  - Use the Approach engine's guess only as a tie-breaker.

### R6. Animation performance (medium)

- **What could go wrong:** React re-rendering the SVG on every frame won't hold 60 fps.
- **Mitigation:**
  - React renders the _structure_ once per keyframe. The tween engine then writes interpolated attributes straight to the DOM through refs inside `requestAnimationFrame`, with no React renders between frames. This goes in its own ADR.
  - Compute the layout for each step lazily, with an LRU cache, instead of computing all of them up front.
  - Draw arrays longer than ~200 cells in a windowed or zoomed view.

### R7. Running shared code is a security issue (medium, easy to miss)

- **What could go wrong:**
  - A share link carries someone else's code. Pressing Run executes it in a worker on our origin.
  - Workers can reach IndexedDB (your history) and `fetch`.
  - In Pyodide, `import js` exposes the worker's JS globals to Python.
- **Mitigation:**
  - Code from a share link **never runs automatically**; it shows a "code from a shared link" banner and waits for an explicit Run.
  - After a runtime loads, the worker removes `fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts` and `indexedDB` from its global scope.
  - A Content Security Policy limits `connect-src` to `'self'`.
  - The tests include a "user code tries to fetch / read IndexedDB" case that must fail.

### R8. LeetCode fetching (medium, for legal and reliability reasons)

- **What could go wrong:**
  - There's no official API, and the terms of service may forbid automated access.
  - Cloudflare may block requests coming from Vercel's IP addresses.
- **Mitigation:** see §4.9. Paste is the main path, and the link mode sits behind a feature flag until I've read the terms and written an ADR.

### R9. Scope (high)

This is a lot of product. M3 and M4 are each probably as big as M0 through M2 combined. §5 lists cut lines so that any scope reduction is a decision you make, not something that happens silently.

---

## 3. Toolchain and environment notes

- Node 24.5 is installed. **pnpm is not installed**, so I'll enable it with `corepack enable` and pin it in `packageManager`.
- System Python is **3.15**. scikit-learn and pandas wheels may lag behind that, and the spec says 3.11. I suggest pinning `ml/` to 3.11 with `uv` (`uv python install 3.11`). `make train` would then work without touching your system Python.
- There's no git repo yet. M0 starts with `git init`.
- Apple clang 21 is installed, which is useful for the local-runner fallback and for checking compiled output against native when testing parity.

---

## 4. Changes I'd make to the spec (each needs a yes/no from you)

**4.1 Move the C++ spike to right after M0 (as "M0.5"), but leave C++ _features_ in M2.**

- The spike's result changes shared decisions: cross-origin-isolation headers, how assets are hosted, worker topology, and the size and progress UI on first load.
- Learning in M2 that we need the local runner would mean redoing M1 plumbing. The spike is time-boxed to one day either way.

**4.2 Use a heap-and-references trace format instead of copied values.**

```ts
type SerializedValue =
  | { t: 'int' | 'float' | 'bool' | 'str' | 'none'; v: ... }
  | { t: 'ref'; id: HeapId };                  // list, dict, set, node, ... live in the heap
type HeapObject = { id: HeapId; kind: 'list' | 'dict' | 'set' | 'tuple' | 'deque' | 'heap' | 'listnode' | 'treenode' | 'opaque'; typeName: string; ... };
TraceEvent = { step, line, kind, frameId, parentFrameId?, funcName,
               localsDelta: { set: Record<string, SerializedValue>; del: string[] },
               heapDelta:   { upsert: HeapObject[] /* element-level patches for big lists */; del: HeapId[] },
               returnValue? }
Trace = { events, checkpoints: FullState[] /* every 256 steps */, truncated, stdout, error? }
```

- **Why:**
  - Aliasing and shared nodes are represented correctly.
  - Cycles terminate, since each object is serialised once per step and referenced by id.
  - Diffs keep a 20k-step trace small.
  - Checkpoints make scrubbing to any step fast.
- In C++, object identity is the address. Vectors and maps are values unless they're references, and `dryrun_trace.hpp` handles that. This gets its own ADR (spec ADR #4).
- **Per-object caps:** about 1,000 elements per container and about 2,000 nodes per linked structure. Anything beyond is marked as truncated in the UI, never cut silently.

**4.3 Pull the constraint parser and a basic paste mode into M1.**
The complexity detector needs the parsed constraints for two things: value ranges in the generators, and the budget it compares against ("needs O(n log n) at n = 10⁵"). Without them, the M1 demo can't show a budget mismatch. M6 then adds the signal rules, the ML and the ladder UI.

**4.4 Make the complexity measurement concrete and bounded.**

- **Total budget:**
  - Default 30 s per analysis, with a visible progress bar and a Cancel button.
  - As written, the spec's protocol (8+ sizes × several shapes × warm-up + 5–7 repetitions, with each run allowed up to 2 s) could take several minutes in Pyodide.
- **Probe shapes first:**
  - Try every input shape at a mid-sized n and keep the slowest 1–2 for the full size ladder.
  - Report a shape as "worst" only if it's clearly slower than the others.
- **Adaptive repetitions:**
  - Use 5–7 repetitions while they're cheap and fewer at large n. The minimum is 3; below that the point is marked low-confidence.
  - At small n, batch calls in a loop so each timed block takes ≥ 5 ms.
- **Copy inputs outside the timer:** make a fresh copy of the input for every repetition, so in-place mutations don't leak between runs.
- **Fitting:**
  - Use weighted least squares on relative error and require c > 0.
  - Rank fits with AICc.
  - Confidence = the Akaike weight of the best model.
  - Neighbouring classes with similar weights form a **tie group**, reported as "O(n log n) · 71%, can't rule out O(n)". "Inconclusive" stays for real noise.
- **More than one size variable (n, m, k):**
  - v1 scales one variable: the one with the largest constraint, shown in the UI.
  - The others follow constraint relationships (`k ≤ n` → k = n/2) or stay at a typical value the user can change.
  - Limitation, stated honestly: true O(n·m) analysis comes later.
- **Validation in CI** (see 4.5).

**4.5 Make the CI accuracy gate deterministic.**

- GitHub's shared runners make wall-clock timings noisy, so a timing-based accuracy gate in CI would flake.
- **Proposal:**
  - CI asserts the accuracy threshold using operation counts, plus a cost model for well-known O(n) built-ins and STL calls: `insert(0, x)` / `erase(begin())` cost `len`, `in` on a list costs `len`, and so on.
  - CI also runs the timing-based validation on fewer sizes and publishes the accuracy table as a CI artifact, **without failing the build**.
  - The README benchmark table comes from a run on a quiet local machine, with the machine named.
- **Thresholds:** set from the first honest run and only raised afterwards, never lowered quietly. I won't make up a target number in advance.

**4.6 Classifier: split the labels into learned and rule-only, and evaluate on LeetCode-style text.**

| Pattern                                                                                                                                                                                                                           | Label source                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| two-pointers, binary-search, greedy, sorting, BFS/DFS (`dfs and similar`), shortest-paths, DSU, trees, DP (parent), bit-manipulation (`bitmasks`), math/number-theory (`math`, `number theory`, `combinatorics`), graphs, strings | **Learned** from CF tags                                                                                                                                                                                                                                                                                    |
| DP-bitmask                                                                                                                                                                                                                        | Learned (`dp` + `bitmasks`)                                                                                                                                                                                                                                                                                 |
| backtracking                                                                                                                                                                                                                      | Learned, weakly (`brute force`). Flagged as low quality                                                                                                                                                                                                                                                     |
| sliding-window, prefix-sums, monotonic-stack, heap, segment-tree/BIT, DP 1D/2D/intervals, binary-search-on-the-answer                                                                                                             | **Rule-only** (text signals + constraints). Optional stretch: _weak labels mined from CodeContests' accepted solutions_ with tree-sitter (`priority_queue` → heap, `pre[i]=pre[i-1]+a[i]` → prefix-sums, while-pop loops on a stack → monotonic). We'd hand-check a sample of 100 and report that precision |
| hashing (hash map)                                                                                                                                                                                                                | Rule-only. CF's `hashing` means string hashing, so we map it to `strings`                                                                                                                                                                                                                                   |

- **Data splits:** grouped by contest id, with near-duplicate statements removed before splitting, and saved in `ml/splits/`.
- **Two evaluation sets:**
  - The CF test set: micro-F1, macro-F1, top-3.
  - A **LeetCode-style set** of ~80 classic problems. I write each statement in my own words and you review the labels. It's reported separately because it measures the domain shift.
- **Confidences:**
  - Calibrate them on the validation set (Platt scaling).
  - Final score = a documented blend of the classifier probability and the rule signals.
  - Show "independent confidence per pattern" in the UI.
- **Licensing:** before downloading anything, I'll check the CodeContests license and fields (I believe the license is CC BY 4.0 and attribution goes in the README). Download with `datasets` in streaming mode and keep only the columns we need, since the full dataset is several GB because of its test cases.

**4.7 Add two small packages.**

- `packages/lang`: web-tree-sitter wrappers, signature detection, a language-neutral `ParamType` AST (`int | i64 | f64 | bool | char | string | array<T> | matrix<T> | ListNode | TreeNode | graph…`), and entry-point detection.
- `packages/gen`: generators **and** shrinkers. Both are driven by `ParamType` and constraints, so they belong together. Complexity and Stress would both depend on it instead of Stress depending on Complexity.
- `runtime-cpp` keeps the instrumentation and uses `lang` for parsing.

**4.8 Self-host everything and enable cross-origin isolation from M0.**

- Set the `COOP: same-origin` and `COEP: require-corp` headers on Vercel and in the Vite dev server.
- **What this enables:**
  - `SharedArrayBuffer`, which most wasm toolchains need.
  - Pyodide's interrupt buffer, so a timeout first tries a soft `KeyboardInterrupt` and only falls back to terminating and respawning the worker. That avoids reloading Pyodide every time.
  - Finer-grained timers.
- **Consequence:** Pyodide, the clang assets and the fonts (`@fontsource/inter`, `@fontsource/jetbrains-mono`) are served from our own origin. That also backs up the "nothing leaves your machine" claim.
- I'll check Vercel's static-file limits against the size of the clang toolchain during the spike.

**4.9 LeetCode link mode: feature flag plus ADR, and treat the future extension as the proper route.**

- I'll read LeetCode's terms at the start of M7.
- **If they forbid automated access:** ship paste-only, and have the link box say "LeetCode import is coming with the browser extension". The extension can read the problem page you already have open, which is cleaner than a server scraping it.
- **If we do fetch:**
  - Only the statement, examples, constraints and code snippets.
  - **Never `topicTags`.** Showing LeetCode's own tags would spoil the hint ladder and make the Approach engine pointless.

**4.10 Use IndexedDB (`idb-keyval`, under 1 KB) from the start** instead of starting with localStorage and migrating later. We don't store traces, since they can be recomputed from code and input.

**4.11 Make samples part of every milestone, not just M7.**
Each milestone's demo needs real sample problems anyway: bubble sort in M1, two pointers / DP grid / memo-fib in M3, the off-by-one window in M5. Each one is added along with the feature it demonstrates, using classic LeetCode problems and signatures (167 Two Sum II, 3 Longest Substring Without Repeating Characters, 704 Binary Search, 62 Unique Paths, 509 Fibonacci, 200 Number of Islands, …).

---

## 5. Revised milestones

Every milestone ends with all tests green, package READMEs and the main README updated, a conventional commit, and a short summary to you (what works / what's limited / how to demo / what's next). **I stop and wait for your OK between milestones.**

| #        | Scope                                                                                                                                                                                                                                                                                                                                                                                                                                                | Demo                                                                     | Exit check                                                                  |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| **M0**   | pnpm monorepo with all package stubs, strict TypeScript, ESLint and Prettier. Vite app shell with the design tokens, resizable panels, tabs, a ⌘K palette whose actions say "coming in M#", CodeMirror with the custom theme (C++ and Python). COOP/COEP headers. A typed worker-RPC scaffold. CI (lint, typecheck, unit, e2e smoke, build). Deploy to Vercel.                                                                                       | Live URL showing the empty shell                                         | CI green; `crossOriginIsolated === true` on the deployed site               |
| **M0.5** | **C++ spike** (1 day): 3 candidates × the 10-file CP corpus, recording compile time, download size, worker compatibility and license                                                                                                                                                                                                                                                                                                                 | Nothing is built; the output is a table                                  | `docs/decisions/001-cpp-runtime.md` written; **you sign off on the choice** |
| **M1**   | Python runtime (lazy Pyodide, real progress bar, cache, executor, timeouts with interrupt then terminate). `lang` (Python signatures). `gen` (int, array, string, grid, tree, graph, list generators). Constraint parser with 40+ tests. Basic paste mode with editable constraint chips. Complexity detector: ladder, shape probing, fitting, tie groups, chart, verdict, budget comparison. Op-count mode. Python validation suite (≥30 fixtures). | Paste bubble sort → "O(n²) · 9x%" with the chart and the budget mismatch | Validation gate in CI                                                       |
| **M2**   | C++ runtime per the ADR: compile worker, run worker, PCH, `bits/stdc++` shim, generated `main` harness (JSON in, JSON out), inline clang diagnostics, timing on the plain build. C++ validation suite (≥30).                                                                                                                                                                                                                                         | The same flow in C++                                                     | C++ gate in CI                                                              |
| **M3**   | Python tracer (heap-and-references format, diffs, checkpoints, caps). Analysis worker. Role inference. `ArrayView`, `VariableWatch`, `GridView`, `RecursionTree`. Key moments with ×N merging. Caption templates with snapshot tests. Tween engine (ADR). Playback controls. Editor line sync. Theatre mode.                                                                                                                                         | LC 167 two pointers; LC 62 DP grid filling in; LC 509 memoised Fibonacci | 60 fps on the 2k-key-moment fixture (measured)                              |
| **M4**   | C++ instrumentation (tree-sitter: brace-less bodies, every `return` path, lambdas including recursive `function<>` lambdas, range-for), `dryrun_trace.hpp`, parity tests (same solution in Python and C++ must give the same trace after normalisation)                                                                                                                                                                                              | The same animations from C++                                             | ≥15 parity pairs green                                                      |
| **M5**   | Stress test plus comparators, type-aware shrinking, a rerun to confirm a failure is reproducible (catches randomised or flaky solutions), divergence Levels 1–3, "Jump to blunder". Root cause = the earliest wrong cell or call whose _inputs_ were all correct, when reads are tracked; otherwise the earliest wrong final write, with lower confidence stated. ≥15 buggy/correct pairs per language                                               | Off-by-one in LC 3's sliding window, found and animated                  | Alignment tests green                                                       |
| **M6**   | Signal rules, the `ml/` pipeline (uv, fixed seeds, `make train`, pytest), JSON weights loaded in the browser, the hint ladder with skeleton templates per pattern per language, `ml/REPORT.md`                                                                                                                                                                                                                                                       | Paste a problem → hint ladder; metrics in the README                     | Macro-F1 gate in pytest; model under 5 MB                                   |
| **M7**   | LeetCode link mode (per the ADR), `HashMapView`, `StackView`/`QueueView`, `HeapView`, `LinkedListView`, `TreeView`, `GraphView`, history drawer, share links (with the no-auto-run banner), onboarding tour, the full sample set                                                                                                                                                                                                                     | The full product                                                         | Share round-trip e2e test                                                   |
| **M8**   | Performance, accessibility, full e2e coverage, README GIFs and benchmarks, final deploy                                                                                                                                                                                                                                                                                                                                                              | Portfolio-ready                                                          | Lighthouse and axe checks; first paint under 1.5 s measured                 |

**Cut lines, in the order I'd suggest them. Nothing gets cut without your OK.**

1. The ONNX embedding model (only worth it if it clearly beats TF-IDF anyway).
2. Weak labels mined from solutions.
3. `GraphView`'s force layout (fall back to a circular or layered layout).
4. `HeapView` sift animations (fall back to a plain tree update).
5. Why-wrong Level 3.

---

## 6. ADRs I'll write

1. `001-cpp-runtime.md` (spike result)
2. `002-trace-format.md` (heap-and-references, diffs, checkpoints, caps)
3. `003-cross-origin-isolation-and-self-hosting.md`
4. `004-worker-topology-and-rpc.md`
5. `005-tween-engine.md` (React for structure, refs and rAF for interpolation)
6. `006-complexity-fitting.md` (weighted least squares, AICc, tie groups, CI gate)
7. `007-classifier.md` (taxonomy split, data splits, calibration, model choice)
8. `008-leetcode-fetch.md` (terms of service, scope, fallback)

---

## 7. Questions for you before M0

1. **Spec changes:** do you approve 4.1–4.11? You can approve all of them, or name any you don't want.
2. **GitHub and Vercel:** should I create the repo with `gh`? I'd suggest a **public** repo: Actions minutes are unlimited for public repos, which matters because e2e runs load Pyodide, and a portfolio project should be public anyway. You'll need to run `vercel login` and link the project once (`! vercel link`), since I can't log in for you.
3. **Python for `ml/`:** is it OK to use `uv` with a pinned 3.11 (your system has 3.15)?
4. **License:** MIT?
5. **LeetCode fetch:** do you agree with 4.9, i.e. feature flag plus ToS check, never showing tags, and the extension as the proper route?
6. **The LeetCode-style evaluation set (4.6):** are you willing to spend ~30 minutes reviewing my labels for ~80 problems? Your labels are what make that number believable to an interviewer.

---

## Post-M8 ideas

Not scheduled. Each one needs Kunal's go-ahead.

- **Optional local C++ runner** (`pnpm dryrun-local`, off by default): native stack depth for recursion-heavy solutions that exceed the browser's limit (ADR 009).
