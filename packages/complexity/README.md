# @dryrun/complexity

The "eval bar". It measures a solution's growth empirically and compares it with the constraint budget. Runtime-agnostic: give it anything with `time` and `countOps`. See [ADR 006](../../docs/decisions/006-complexity-fitting.md).

## Public API

| Export                                       | What it does                                                                                                                                                                                           |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `analyzeComplexity(runtime, options)`        | Shape probe, size ladder, early stops (2 s per call, 30 s total, predicted recursion depth), fit, budget verdict, estimate at the constraint maximum. Results stopped early are marked `extrapolated`. |
| `fitComplexity(points, candidates, options)` | Weighted least squares on 9 growth models (the exponential fits its own base), AICc ranking, Akaike-weight confidence, tie groups, inconclusive detection.                                             |
| `sizeLadder`, `predict`, `verdictLabel`      | Helpers.                                                                                                                                                                                               |

## Validation suite

36 Python reference functions with known complexity live in `fixtures/python/`: hidden quadratics, shape-dependent sorts, memoised and plain recursion, grids, DP, Floyd-Warshall, subsets and more. `src/validation.test.ts` runs the real detector on every one of them through Pyodide.

| Mode                            | Exact | Within tie group |
| ------------------------------- | ----- | ---------------- |
| Operation count (CI gate ≥ 94%) | 97.2% | 97.2%            |
| Time (reported)                 | 86.1% | 91.7%            |

```bash
pnpm exec vitest run packages/complexity/src/validation.test.ts                      # ops, gated
COMPLEXITY_MODE=time WRITE_VALIDATION=1 pnpm exec vitest run packages/complexity/src/validation.test.ts
```

Results are written to `validation/python-*.json`.

## Limitations

- One parameter grows at a time.
- Wall-clock verdicts can be a log factor off (n vs n log n). They're reported as a tie, and an op count can settle it.
- A very fast O(1) function can come out inconclusive in timing mode, while operation count gets it right.
