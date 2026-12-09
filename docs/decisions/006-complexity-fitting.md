# ADR 006: Complexity fitting

**Status:** accepted (M1) · **Date:** 2026-12-09

## Context

The complexity detector (spec §6.2) must name a solution's growth class from measurements in a browser, say how sure it is, and never present a guess as fact. Two very different measurements are available:

- **Wall-clock time** sees all the work, including work hidden inside built-ins, but it's noisy. It also drifts _systematically_: allocation, caches and interpreter effects make real Python timings grow a little faster than theory, especially at small n.
- **Operation counts** (`sys.monitoring` line and backward-jump events, plus a cost model for built-ins) are exact and repeatable. They can't see bytecode-level work such as `x in list`, slicing or concatenation.

## Decision

**Measurement** (`analyzeComplexity`):

1. **Size ladder:** geometric sizes from 16 up to the constraint maximum, at least 8 when possible. Tiny ranges (exponential problems) use evenly spaced integers.
2. **Shape probe:** every input shape the parameter supports is measured at a mid-ladder size. The ladder then uses the slowest one, plus any shape within 67% of it, at most 2.
3. **Timing:**
   - 5 repetitions, median.
   - Fast calls are batched until a timed block lasts 5 ms.
   - Inputs are rebuilt from JSON outside the timer. They are reused when the call doesn't modify its input; otherwise each call gets a fresh copy.
   - Every call gets a fresh `Solution` instance and cold memo caches, as each LeetCode test does.
4. **Stopping:** the ladder stops before trouble rather than walking into it, and labels the result as extrapolated:
   - a predicted single call over 2 s
   - a predicted step that won't fit the remaining 30 s budget
   - recursion predicted to pass the limit (ADR 009)

**Fitting** (`fitComplexity`):

- Candidates: 1, log n, n, n log n, n log² n, n², n² log n, n³ and exponential. The exponential fits its own base, because naive Fibonacci grows like 1.62ⁿ, not 2ⁿ.
- Weighted least squares on y = c·f(n) + d, with c > 0 and d ≥ 0.
  - Weights are 1/y² (relative error) × log²n, so large sizes, where asymptotic growth shows, count more than small ones.
- Ranked by AICc. **Confidence** is the best model's Akaike weight.
- **Tie group:** neighbouring classes whose weight is at least 25% of the best are reported as "can't rule out". The result is **inconclusive** when there are fewer than 4 points, when an unrelated class is that close, or when the tie spans more than 3 classes.
- Two adjustments, chosen on the validation suite:
  - a +4 AICc prior against classes that are rare in DSA (n log² n, n² log n)
  - a 5% relative error floor for _timing only_, so systematic drift below that isn't read as evidence

**Both views:**

- Time is the default.
- When timing leaves a tie, the UI offers "Separate them with an operation count".
- When counting is ambiguous, it offers "Check with timing".

## Results (Python, 36 fixtures, `packages/complexity/fixtures/python`)

| Mode            | Exact             | Within tie group | CI                  |
| --------------- | ----------------- | ---------------- | ------------------- |
| Operation count | **97.2%** (35/36) | 97.2%            | gated: ≥ 94%        |
| Time            | 86.1% (31/36)     | 91.7%            | reported, not gated |

The op-count miss is `x in list`: the scan is a bytecode, not a call, so counting can't see it. Timing catches it.

The timing misses:

- `builtin_sort` measures as n log² n. Pyodide's sort gets slower per element as lists outgrow caches.
- Hash-map loops sometimes measure as n log n.
- A 0.2 µs O(1) call is honestly reported as inconclusive.

## Consequences

- CI gates on op-count accuracy because it's deterministic. Timing accuracy on shared CI runners would flake.
- Floors are only ever raised.
- Wall-clock verdicts can be one log factor off. The UI says so ("can't rule out"), and confidence drops when that happens instead of claiming 99%.
- The fit options are a tunable surface. Changing them requires rerunning both validation modes (`COMPLEXITY_MODE=time WRITE_VALIDATION=1 pnpm exec vitest run packages/complexity/src/validation.test.ts`) and updating this ADR.
