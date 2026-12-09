# Build "Dryrun" — Stockfish for DSA

> Original product brief from Kunal, saved verbatim as the source of truth. Changes are proposed in `docs/plan.md` and recorded as ADRs in `docs/decisions/`; this file is not edited.

> Working name: **Dryrun** (final name TBD — use it everywhere via a single `APP_NAME` constant so it's a one-line rename later).

You are building a portfolio-grade web app, from an empty repo, for me (Kunal), a CS student who grinds DSA in **C++** and **Python**. I will use this tool every day, and I want to show it to interviewers at Big Tech and fintech companies. Treat this as a real product, not a demo.

Read this whole document before writing any code. Then follow the **Working agreement** at the end.

---

## 1. The product in one paragraph

Dryrun is like chess analysis for DSA solutions. Before you code, an **Approach engine** reads the problem and gives a hint ladder (the "opening book"). After you code, the **Complexity detector** measures your code's real Big-O (the "eval bar"). If your code is wrong, **Why-wrong** finds a minimal failing input and the exact step where your logic diverges from a correct solution (the "blunder finder"). The **Animator** replays your solution as a smooth, captioned animation (the "game replay"). Everything runs **in the browser**, is **free** (no paid APIs, no LLM tokens), and the code never leaves the user's machine.

## 2. Hard constraints (non-negotiable)

1. **₹0 to run.** No paid APIs, no OpenAI/Anthropic/any hosted LLM calls, no paid hosting. Free tiers only (Vercel or Netlify).
2. **User code runs in the browser**, inside Web Workers. Never on a server. (Exception: the optional local C++ runner fallback in §5.3, off by default.)
3. **Languages for v1: Python and C++.** Python via Pyodide. C++ compiled to WebAssembly in the browser (see §5.3).
4. **Never fake anything.** No hardcoded "example results" shown as real output. If a feature can't handle an input, say so clearly in the UI with the reason.
5. **Web app first.** Structure the code so a browser extension (a "Analyze in Dryrun" button on LeetCode) can be added later by reusing packages. Do NOT build the extension in v1.
6. **No accounts in v1.** Persistence goes through a `StorageAdapter` interface (§9) so accounts or cloud saves can be added later without refactoring.

## 3. Tech stack

- **Frontend:** React 18 + TypeScript (strict) + Vite.
- **Monorepo:** pnpm workspaces.
- **Editor:** CodeMirror 6 (lighter than Monaco), with C++ and Python modes, a custom dark theme matching §8, and line highlighting driven by the animator.
- **State:** Zustand (simple, no boilerplate).
- **Styling:** CSS variables for design tokens + CSS Modules (or vanilla-extract). No component kits that make it look generic.
- **Animation canvas:** SVG rendered by React, with a custom timeline/tween engine (§6.4). You may use `d3-scale`, `d3-shape` and `d3-hierarchy` for maths and layout only, not for DOM control.
- **Charts** (complexity curves): lightweight custom SVG or `visx`.
- **Python runtime:** Pyodide in a dedicated Web Worker.
- **C++ runtime:** clang compiled to WASM, running in a Web Worker (decide via the spike in §5.3).
- **ML inference in the browser:** `onnxruntime-web`, or plain JSON weights if the model is linear (§6.1).
- **ML training (offline, in the repo):** Python 3.11, scikit-learn, pandas, and the Hugging Face `datasets` library.
- **Parsing:** `web-tree-sitter` with the C++ and Python grammars (for C++ instrumentation, signature detection and pattern heuristics).
- **Tests:** Vitest (unit), Playwright (e2e), pytest (ML pipeline).
- **CI:** GitHub Actions running lint, typecheck, unit tests, e2e tests and the build on every push and PR.
- **Deploy:** Vercel (static site + one serverless function for fetching LeetCode problems).

## 4. Repo structure

```
dryrun/
├─ apps/
│  └─ web/                     # React app (Vite)
├─ packages/
│  ├─ core/                    # shared types: Trace, VisualSpec, Problem, AnalysisResult…
│  ├─ runtime-python/          # Pyodide worker, executor, tracer (sys.settrace)
│  ├─ runtime-cpp/             # clang→WASM worker, compiler wrapper, instrumentation
│  ├─ complexity/              # input generators, timing harness, curve fitting
│  ├─ stress/                  # random testing, input shrinking, output diffing
│  ├─ trace-align/             # aligning two traces, finding the divergence point
│  ├─ animator/                # trace → key moments → VisualSpec → timeline
│  ├─ renderer/                # SVG primitives + timeline/tween engine
│  ├─ approach/                # constraint rules + classifier inference + hint ladder
│  └─ storage/                 # StorageAdapter + LocalStorage impl + URL share codec
├─ ml/                         # Python: dataset prep, training, eval, export
├─ api/                        # Vercel serverless function: LeetCode problem fetch
├─ e2e/                        # Playwright tests
├─ docs/                       # architecture.md, decisions/ (ADRs), screenshots/GIFs
└─ README.md
```

Every package has its own `README.md` (purpose, public API, limitations) and its own tests.

## 5. Shared foundations

### 5.1 Core types (`packages/core`)
Define and document these before building features:
- `Problem { id?, source: 'leetcode' | 'paste', title, statement, constraints: Constraint[], examples: Example[], functionSignature? }`
- `Constraint { variable, min, max, raw }`, e.g. `{variable:'n', min:1, max:1e5, raw:'1 <= n <= 10^5'}`
- `Solution { language: 'python' | 'cpp', code, entryPoint }`
- `TraceEvent { step, line, kind: 'line' | 'call' | 'return' | 'exception', frameId, parentFrameId?, funcName, locals: Record<string, SerializedValue>, returnValue? }`
- `SerializedValue`: a tagged union covering int, float, bool, string, list/vector, 2D list/vector, dict/map, set, tuple/pair, deque/stack/queue, a linked-list node (detected by `.next`), a tree node (detected by `.left`/`.right`), and an `opaque` fallback.
- `Trace { events: TraceEvent[], truncated: boolean, stdout, error? }`
- `VisualSpec`, `Timeline`, `ComplexityResult`, `StressResult`, `DivergenceResult`, `HintLadder`, as described in §6.

### 5.2 Python runtime (`packages/runtime-python`)
- Load Pyodide lazily in a Web Worker. Show a real loading progress bar in the UI and cache it after the first load (service worker or the browser cache).
- **Executor:** run `entryPoint(*args)` and capture the return value, stdout and exceptions.
- **Tracer:** use `sys.settrace` limited to the user's code (skip stdlib frames). Snapshot locals at every line event, serialised into `SerializedValue`.
- **Safety limits:** max 20,000 trace events (mark the trace `truncated` beyond that) and max 5 s wall time. On timeout, terminate the worker and spawn a fresh one. No network or filesystem access is exposed to user code.
- **Snapshot cost:** diff-encode locals between steps (store only what changed) so traces of 20k steps stay small in memory.

### 5.3 C++ runtime (`packages/runtime-cpp`), so start with a spike
C++ in the browser is the riskiest part, so **before building C++ features, run a time-boxed spike (max 1 day)** and record the decision in `docs/decisions/001-cpp-runtime.md`.

**Candidates to evaluate:** an in-browser clang→WASM toolchain (for example YoWASP's clang packages, binji's wasm-clang, or similar maintained options — check what's current and maintained).

**Judge each on:**
- Does it compile typical competitive-programming C++17 (`<bits/stdc++.h>` or the standard headers, `vector`, `unordered_map`, `priority_queue`, recursion, lambdas)?
- First-load download size and time.
- Time to compile a 100-line file.
- Whether it works inside a Web Worker.
- License.

**Tracing C++ without a debugger, via source instrumentation:**
- Parse the user's code with tree-sitter-cpp.
- Inject a `DRYRUN_TRACE(line, …vars)` macro call after each statement inside user functions, plus `DRYRUN_ENTER`/`DRYRUN_EXIT` at function boundaries (handle every `return` path).
- Ship a `dryrun_trace.hpp` header that serialises supported types into the same `TraceEvent` JSON format as Python.
- **Supported in v1:** `int`, `long long`, `double`, `bool`, `char`, `string`, `vector<T>`, `vector<vector<T>>`, `pair`, `map`, `unordered_map`, `set`, `unordered_set`, `stack`, `queue`, `deque`, `priority_queue` (via a copy), and user `ListNode`/`TreeNode` structs. Anything else serialises as `opaque` with its type name.
- Keep the untouched (non-instrumented) build for Complexity timing, so the instrumentation never distorts timings.

**Fallback:** if no in-browser option passes the spike, implement an **optional local runner**: a tiny local server the user starts with one command, which compiles with their system `g++`. The UI detects it on `localhost`. It's **off by default**, documented clearly, and only for C++.

**Input/output convention for both languages:** support LeetCode-style function solutions (`class Solution { public: int f(vector<int>& nums) {...} }` in C++, `class Solution: def f(self, nums: List[int]) -> int` in Python). Auto-detect the entry method with tree-sitter and let the user override it with a dropdown.

## 6. The four features

### 6.1 Approach engine (`packages/approach` + `ml/`): "the opening book"

**Input:** a `Problem`, either fetched from a LeetCode link (§7) or pasted.

**Part A, constraint rules (deterministic):**
- Parse constraints from the text (handle `10^5`, `10⁵`, `1e5`, `2 * 10^5`, `<=`, `≤`, and ranges spread across lines).
- Map the largest input size to a **complexity budget**, assuming ~10⁸ simple operations per second:
  - n ≤ 12 → O(n!) or O(2ⁿ·n) okay
  - n ≤ 25 → O(2ⁿ)
  - n ≤ 500 → O(n³)
  - n ≤ 5000 → O(n²)
  - n ≤ 10⁶ → O(n log n)
  - larger → O(n) or O(log n)
- Detect signals in the text: "sorted", "subarray", "substring", "minimum maximum", "k-th", "shortest path", "grid", "intervals", "modulo 10^9+7", "number of ways", "tree", "parentheses", "palindrome" and so on. Each signal maps to candidate patterns with a weight.

**Part B, a trained classifier (₹0, runs in the browser):**
- **Dataset:** a freely licensed competitive-programming dataset with problem statements and tags. DeepMind's CodeContests on Hugging Face includes Codeforces statements, tags and ratings — verify the license and the fields before using it. Optionally enrich it with tags and ratings from the free Codeforces API (`problemset.problems`).
- **Labels:** map Codeforces tags to my pattern taxonomy: two-pointers, sliding-window, binary-search (including "on the answer"), prefix-sums, hashing, greedy, sorting, stack/monotonic-stack, heap, BFS/DFS, shortest-paths, DSU, trees, DP (1D/2D/bitmask/intervals), backtracking, bit-manipulation, math/number-theory, graphs, strings, segment-tree/BIT.
- **Model:** start simple. TF-IDF (word + character n-grams) with one-vs-rest logistic regression, multi-label. Only consider a small embedding model exported to ONNX if it beats the baseline by a clear margin on the held-out set.
- **Evaluation:** a fixed train/validation/test split saved in the repo. Report micro-F1, macro-F1 and top-3 accuracy, plus a confusion summary, in `ml/REPORT.md` and the README.
- **Export:** linear models as compact JSON (vocabulary + weights) loaded by `packages/approach`; anything else as ONNX for `onnxruntime-web`. Keep the model file under ~5 MB.
- **Reproducibility:** `ml/train.py` with fixed seeds and a `make train` target. Never commit raw datasets; download them with a script.

**Output: a hint ladder (progressive reveal; the user clicks to go one level deeper):**
1. **Budget:** "n ≤ 10⁵ → you need about O(n log n) or better."
2. **Family:** "This smells like *binary search on the answer* (72%) or *greedy* (41%)." Show the top 3 with confidence bars.
3. **Why:** the specific signals that matched ("asks for the *minimum possible maximum*; the answer is monotonic").
4. **Skeleton:** a pattern template in the user's language with blanks, *not* a full solution.

Clearly label it as a guess, never an answer.

### 6.2 Complexity detector (`packages/complexity`): "the eval bar"

**Goal:** measure the real time complexity of the user's solution empirically, and flag a mismatch with the budget from 6.1 (e.g. "your solution is O(n²) and needs O(n log n) for n = 10⁵").

**Input generation:**
- Infer parameter types from the signature (C++ types, Python type hints) via tree-sitter.
- Built-in generators for each type: arrays of ints (random, sorted, reverse-sorted, all-equal, with value ranges from the constraints), strings (random, single repeated char, alphabet from the constraints), 2D grids, trees (random, line-shaped, balanced), graphs (sparse/dense edge lists), linked lists, ints.
- **Worst-case shaping:** run each size with several input *shapes* and take the slowest. Many algorithms are only slow on specific shapes, like sorted input for a naive quicksort.
- An **advanced mode** where the user writes their own generator function `gen(n)` in the same language.

**Measurement:**
- Size ladder: geometric sizes (e.g. 2⁶ … up to the constraint maximum or until a time cap), at least 8 points.
- For each size: a warm-up run, then 5–7 repetitions; use the median. Use `performance.now()` in the worker, and also count operations if instrumented counting is enabled.
- Stop climbing sizes when one run exceeds 2 s, and record that.
- Optional **operation-count mode:** count loop iterations and calls through light instrumentation, which removes timer noise. Offer it as a toggle and show both views.

**Fitting:**
- Candidate models: 1, log n, n, n log n, n log² n, n², n² log n, n³, 2ⁿ.
- Fit each with least squares on `t = c·f(n) + d`, choose the best with a penalised score (AIC or similar), and compute a **confidence** from how far ahead the best fit is compared with the runner-up.
- If confidence is low (noisy, too few points), say "inconclusive" and suggest operation-count mode.
- Also estimate the time at the constraint maximum: "at n = 10⁵ this would take ~38 s ❌ (limit is about 1–2 s)."

**Validation suite (required):** `packages/complexity/fixtures/` with at least 30 reference functions in each language whose complexity is known (linear scan, binary search, merge sort, bubble sort, nested loops, memoised vs. plain recursive Fibonacci, sorting inside a loop, hidden O(n²) like `list.insert(0, x)` in Python or `vector.erase(begin())` in C++, etc.). CI runs the detector on all of them and asserts an accuracy threshold. Put the accuracy table in the README.

**UI:** a log-log chart of the measured points with the fitted curve and the runner-up as a dashed line, a big verdict chip ("O(n log n) · 94% confident"), a budget comparison, and the slowest input shape that was found.

### 6.3 Why-wrong (`packages/stress` + `packages/trace-align`): "the blunder finder"

**Inputs:** the user's solution plus a **reference**. The reference can be (a) a correct solution the user pastes, or (b) a brute-force the user writes quickly. The UI should push (b): "Write the dumbest correct solution, even exponential — we'll do the rest."

**Step 1, stress test:**
- Generate many small random inputs (reusing the §6.2 generators at small n), run both solutions, compare outputs.
- Comparators: exact match, unordered-list match (for "return in any order" problems), float tolerance. The user picks one, with a sensible auto-guess.
- Stop at the first mismatch, then report how many tests passed.

**Step 2, shrink (delta debugging):** minimise the failing input (shorter arrays, smaller values, smaller n) while it still fails, so the user gets something like `nums = [2, 2, 1]` instead of a 40-element array.

**Step 3, find the divergence:**
- Trace both solutions on the minimal input.
- **Level 1 (always available):** output diff ("expected 3, got 2") plus the user's trace, with the steps that wrote to the returned value highlighted.
- **Level 2 (shared structure):** if both solutions have variables with the same role (same name, or the same shape — e.g. both fill a `dp` array of the same dimensions), align by value and report the **first cell or variable whose value differs**, with the step and line where the user's version wrote it. Example: "`dp[2][1]` should be 3 but you wrote 2 at line 14 (step 37)."
- **Level 3 (recursion):** if both are recursive with matching signatures, compare return values per argument tuple and report the first call that returned something different.
- Report which level found the answer and how confident it is. Don't pretend to find a divergence when you can't.

**UI:** the minimal failing input in a card, expected vs. actual, and a **"Jump to blunder"** button that opens the Animator at the exact step, with the bad write flashing red and a caption explaining it.

### 6.4 Animator (`packages/animator` + `packages/renderer`): "the replay"

**Pipeline:** `Trace` → role inference → `VisualSpec` → key-moment selection → `Timeline` → SVG render.

**Role inference (heuristics, no LLM):**
- Data structure roles from `SerializedValue` types: a 1D array, a 2D grid (DP table vs. a matrix input, based on whether it's written during the run), a hashmap, a set, a stack/queue/deque, a heap, a linked list, a tree, a graph (an adjacency list or edge list).
- **Pointer variables:** integer locals that are used as indices into an array and change over time (detected by checking values against the array's length across the trace, plus name hints like `i, j, l, r, lo, hi, left, right, slow, fast, mid`).
- **Window:** two pointers into the same array where `l ≤ r` holds throughout → render a highlighted range.
- **Recursion:** call/return events build a call tree.
- **Accumulators:** `ans`, `res`, `best`, `count`, `sum` and similar get a pinned "watch" card.
- Use the Approach engine's pattern guess as a tie-breaker hint when one is available.
- The user can **override** any role in a side panel (e.g. "treat `k` as a pointer into `nums`").

**Visual primitives (`packages/renderer`), each a React SVG component driven by the timeline:**
- `ArrayView`: cells with values, index labels, pointer arrows that slide (labelled `l`, `r`, `i`…), a highlighted window range, comparisons flashing, swaps animated as cells crossing over.
- `GridView`: a DP table that fills cell by cell, with arrows from the cells each value was computed from (inferred from reads just before the write when instrumentation allows; otherwise omitted rather than guessed).
- `RecursionTree`: nodes appear on call and collapse on return, showing their return value; memo hits are marked distinctly. Layout with `d3-hierarchy`. Large trees auto-collapse subtrees beyond a limit, with an expand control.
- `HashMapView`: a key → value list with insert/update/delete animations.
- `StackView` / `QueueView`: push and pop animations.
- `HeapView`: a tree layout with sift-up/sift-down movement.
- `LinkedListView`: nodes and arrows; pointer re-wiring animates.
- `TreeView`: binary trees, with the current node highlighted.
- `GraphView`: a force-directed layout computed once and then fixed; visited/frontier colouring for BFS/DFS.
- `VariableWatch`: scalar locals, changing values ticking like a counter.

**Key-moment selection:**
- A raw trace may have 20k steps. Compress it to an *interesting* subset by keeping steps where:
  - a tracked structure changes,
  - a pointer moves to a new region,
  - a call or return happens,
  - a branch decision flips,
  - or the accumulator improves.
- Merge repetitive runs ("the loop advanced `r` 14 times without the window changing" → one step with a "×14" badge).
- The user can toggle between **"Story mode"** (key moments only) and **"Every step"**.

**Captions (template-based, no LLM):**
- Generate one plain-English line per key moment from event templates. Examples: "`r` moves to index 4 (value 7)", "window now holds a duplicate 3 → `l` jumps to 2", "`dp[2][3]` = `dp[1][3]` + `dp[2][2]` = 5", "call `dfs(3)` → returns 2 (memo hit)".
- The templates must read naturally. Write a large template set and test it with snapshot tests.

**Timeline and tween engine:**
- A custom engine: a timeline is a list of keyframes, each a set of property tweens on primitive elements.
- Easing curves in a 3Blue1Brown style (smooth ease-in-out).
- `requestAnimationFrame`, 60 fps target, no layout thrashing; precompute layouts per step.
- **Playback controls:** play/pause (Space), step forward and back (→ / ←), a scrubbable timeline with key-moment ticks, speed 0.25×–4×, and a "Story mode / Every step" toggle.
- **Linked to the editor:** the current line is highlighted in CodeMirror, and clicking a line jumps to the next step that runs it.

## 7. Problem input (LeetCode link + paste)

- **Paste mode:** a big textarea; parse it into `Problem` (title, statement, constraints, examples) with forgiving heuristics. Show the parsed constraints as editable chips so the user can fix mistakes.
- **LeetCode link mode:** the user pastes `https://leetcode.com/problems/<slug>/`. A **Vercel serverless function** in `/api/leetcode` fetches the public problem description for that slug. The browser can't call LeetCode directly because of CORS.
  - LeetCode has **no official public API**, so check their terms first and keep this minimal: fetch only the public statement, cache the result (at the edge or in-memory), rate-limit, and send a clear User-Agent.
  - If fetching fails or is blocked, fall back to paste mode with a friendly message. The app must work 100% with paste alone.
  - Convert the HTML statement to clean text and parse the constraints and the function signature (the default code snippet for C++/Python if it's available in the response).
- Example tests from the statement become one-click "Run examples."

## 8. UI and UX: a Linear-style shell with 3Blue1Brown-style animations

**Overall feel:** a dark, sharp, calm app shell like Linear or Raycast, with an animation canvas that feels like a 3Blue1Brown video. It should be fast, keyboard-first, and should never look like a generic AI-generated dashboard.

**Design tokens (CSS variables):**
- Background `#0B0B0F`, raised surfaces `#121218` and `#17171F`, hairline borders `rgba(255,255,255,0.06)`.
- Text: primary `#EDEDF2`, secondary `#9A9AA8`, muted `#5F5F6E`.
- **Canvas palette (3B1B-inspired):** canvas `#000000`, blue `#58C4DD`, yellow `#FFD43B`, green `#83C167`, red `#FC6255`, teal `#5CD0B3`, used for semantic roles (pointer = yellow, window = blue, success = green, blunder = red).
- Typography: Inter for the UI and JetBrains Mono for code and values, with a tight type scale.
- Radius 8 px, an 8 px spacing grid. Motion: 150–250 ms UI transitions, smooth and longer easing on the canvas.
- Support `prefers-reduced-motion`: tweens become cross-fades.

**Layout (desktop first, works down to 1280 px; a graceful read-only view on mobile):**
- **Top bar:** logo/name, a problem input (URL or "Paste problem"), language switch (C++ / Python), Run, Share, ⌘K.
- **Left panel (resizable):** the problem (collapsible) above the CodeMirror editor.
- **Right panel, tabs:**
  1. **Approach:** the hint ladder.
  2. **Complexity:** the chart and verdict.
  3. **Debug:** the Why-wrong flow (reference editor, stress progress, minimal input, "Jump to blunder").
  4. **Animate:** the canvas plus playback bar. It can **expand to fullscreen** ("theatre mode").
- **Command palette (⌘K):** run examples, analyse complexity, start stress test, animate, switch language, load a sample problem, share, toggle story mode, open shortcuts help.
- **Keyboard shortcuts:** ⌘Enter run, ⌘K palette, Space play/pause, ←/→ step, `[`/`]` speed, `F` fullscreen canvas, `?` shortcuts overlay.

**States to design properly:**
- First load, showing the Pyodide/clang download progress with an honest size and an ETA.
- Empty states: no problem yet, no code yet. Offer "Try a sample" with built-in sample problems and solutions for each feature: two pointers, sliding window, binary search, a DP grid, recursion with memo, BFS on a grid, plus a buggy solution to demo Why-wrong.
- Compile errors (C++), shown inline in the editor with clang diagnostics.
- Runtime errors, timeouts and truncated traces, each with a clear explanation and the next thing to try.
- Unsupported types, shown as `opaque` with a tooltip explaining why.

**Onboarding:** a 4-step skippable tour pointing at the four tabs. Don't show it again after it's dismissed.

## 9. Persistence (keep it flexible; accounts may come later)

- A `StorageAdapter` interface (`saveAnalysis`, `listHistory`, `load`, `delete`) with a `LocalStorageAdapter` (IndexedDB via `idb-keyval` if the data gets big) in v1. Recent sessions appear in a history drawer.
- **Share links:** encode the problem, code, language and current tab into the URL hash, compressed with `lz-string`. Opening the link restores the full session. Nothing goes to a server.
- Write the adapter so a future `CloudAdapter` (e.g. Supabase) can be dropped in, and document how in `docs/`.

## 10. Quality bar

- TypeScript `strict`, ESLint + Prettier, no `any` without a comment explaining why.
- **Unit tests for every package** (Vitest), including:
  - The constraint parser: 40+ real constraint strings.
  - Complexity fitting: synthetic curves with noise.
  - The §6.2 validation suite, with an accuracy threshold enforced in CI.
  - Input shrinking: known minimal cases.
  - Trace alignment: paired buggy/correct solutions in both languages, at least 15 pairs.
  - Role inference: fixture traces → expected `VisualSpec`.
  - Caption templates: snapshot tests.
  - The URL share codec: round-trips.
- **pytest** for the ML pipeline: data loading, label mapping, a model-size budget, and a minimum macro-F1 assertion.
- **Playwright e2e:** paste a problem → run the examples → complexity verdict appears → the Why-wrong demo finds the blunder → the animation plays and the scrubber works → a share link restores the session.
- **CI:** GitHub Actions on push/PR: install, lint, typecheck, unit, e2e (headless), build. Cache pnpm and Pyodide.
- **Performance:** first paint under 1.5 s on a decent connection with runtimes loaded lazily; canvas at 60 fps on traces of ~2k key moments; the main thread never blocks for more than 50 ms (all execution in workers).
- **Accessibility:** focus states, keyboard reachability, sufficient colour contrast, an ARIA live region for captions.

## 11. README (portfolio-grade)

- A hero GIF of the animator replaying a sliding-window solution, plus GIFs of the complexity verdict and "Jump to blunder."
- A one-line pitch ("Stockfish for DSA"), a live demo link, and the feature list.
- An architecture diagram in Mermaid: workers, packages, data flow from code → trace → spec → timeline.
- **Benchmarks:** complexity-detector accuracy on the validation suite (by language), classifier metrics (micro/macro-F1, top-3), runtime load sizes and times.
- Honest limitations: supported C++ types, trace caps, cases where Why-wrong falls back to Level 1.
- Local setup in 3 commands, how to train the model, how to run the tests.
- A "How it works" section for each feature (this is what I'll walk interviewers through).

## 12. Milestones (build in this order; each ends with a working demo)

**M0: Skeleton.** The monorepo, the Vite app shell with the design tokens, layout, ⌘K palette (stubbed actions), CodeMirror with the theme, CI running, deployed to Vercel. *Demo: a live URL with the empty shell.*

**M1: Python runtime + Complexity detector (Python).** Pyodide worker, executor, generators, timing, fitting, chart, the validation suite passing in CI. *Demo: paste a bubble sort → "O(n²) · 97%", with the chart.*

**M2: C++ runtime spike + Complexity detector (C++).** Spike, ADR, the C++ worker, compile errors inline, timing on the untouched build. *Demo: the same flow in C++.*

**M3: Tracer + Animator v1.** The Python tracer, role inference, and the `ArrayView`, `VariableWatch`, `GridView` and `RecursionTree` primitives, key moments, captions, playback, editor line sync. *Demo: two-sum with two pointers, a DP grid filling in, recursive Fibonacci with memo.*

**M4: C++ tracing.** Instrumentation via tree-sitter, `dryrun_trace.hpp`, parity tests against Python on equivalent solutions. *Demo: the same animations from C++ code.*

**M5: Why-wrong.** Stress testing, shrinking, Levels 1–3 divergence, "Jump to blunder." *Demo: an off-by-one sliding-window bug found and animated.*

**M6: Approach engine.** The constraint parser, rules, the ML pipeline in `ml/`, browser inference, the hint ladder UI. *Demo: paste a problem → the hint ladder, with the metrics in the README.*

**M7: Problem input + remaining primitives + persistence.** LeetCode fetch with the paste fallback, the `HashMap`, `Stack`/`Queue`, `Heap`, `LinkedList`, `Tree` and `Graph` views, history, share links, onboarding tour, samples.

**M8: Polish.** Performance pass, accessibility pass, full e2e coverage, README GIFs and benchmarks, final deploy.

## 13. Working agreement (how you, Claude Code, should work)

1. **Plan first.** Before M0, write `docs/plan.md`: your understanding of the product, risks (C++ in the browser, trace size, role inference accuracy), and any decisions you'd change in this spec, with reasons. Wait for my OK.
2. **One milestone at a time.** At the end of each: run all tests, update the README and package docs, commit with clear conventional-commit messages, and give me a short summary covering what works, what's limited, how to demo it, and what's next.
3. **Ask before** adding a heavy dependency (anything over ~200 KB gzipped on the main bundle), changing the stack, or dropping a feature.
4. **Record decisions** as short ADRs in `docs/decisions/` (the C++ runtime, the model choice, the tween engine design, the trace format).
5. **No fake results, no placeholder data in the shipped UI.** If something isn't implemented yet, the UI says "coming in M#."
6. **Keep it real for me:** I code DSA in C++ on LeetCode daily. Use real LeetCode-style signatures and real classic problems in the samples and tests.
7. **When stuck** on something hard (e.g. a C++ edge case), choose the simplest version that works honestly, document the limitation, and move on. Don't silently cut scope.
