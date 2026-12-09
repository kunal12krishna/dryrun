# @dryrun/approach

The "opening book". **M1 ships the deterministic half:** reading pasted problems, parsing constraints, and the complexity budget. Signals, the classifier and the hint ladder arrive in M6.

## Public API

| Export                          | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `parseProblemText(text)`        | Pasted LeetCode text → `Problem` (title, statement, examples as named inputs, constraints) plus the parsed constraint details. Drops the difficulty line; keeps follow-ups in the statement.                                                                                                                                                                                                                                                                                                             |
| `parseConstraints(text)`        | Constraint lines → `{ constraints, aliases, notes }`. Handles `10^5`, `10⁵`, `1e5`, `2 * 10^5`, `2·10⁵`, `10**9 + 7`, `-2^31`, `1,000`, `≤ ≥ < >`, chains (`0 <= a <= b <= 10^4`), variable lists (`1 <= m, n <= 300`), descending chains, bounds wrapped across lines or inside parentheses, `m == grid.length` aliases, fixed lengths (`intervals[i].length == 2`), "number of nodes … in the range [a, b]", and symbolic bounds (`k <= nums.length`, resolved through other constraints and aliases). |
| `complexityBudget(constraints)` | Largest size bound → the slowest class that fits (~10⁸ simple operations per second), e.g. "nums.length ≤ 10⁵, so you need about O(n log n) or better."                                                                                                                                                                                                                                                                                                                                                  |
| `evaluateNumber(text)`          | The arithmetic evaluator behind the parser.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `parseValue(text)`              | LeetCode values: JSON plus Python spellings (`True`, `None`, single quotes).                                                                                                                                                                                                                                                                                                                                                                                                                             |

## Tests

77 unit tests, including 30 real constraint strings, 11 number formats and full pasted problems.

## Limitations

- Strict bounds (`<`) are tightened by 1 only when the bound is an integer.
- Quantities are recognised as sizes by name (`.length`, `n`, `m`, "number of …"). A size spelled otherwise needs editing in the constraint chips.
- Examples whose output is prose ("see explanation") keep their inputs but have no expected value.
