# @dryrun/gen

Input generators driven by a function's signature and the problem's constraints. Used by Complexity (M1) and, with shrinkers, by Why-wrong (M5).

## Public API

| Export                                                                     | What it does                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `planInputs(fn, constraints, { notes, aliases, sizeVariable, sizeParam })` | Decides, for each parameter, whether it grows with n (`size`), follows n (`relative`, e.g. `k <= nums.length` → k = n/2) or stays typical (`fixed`). It also reads value ranges, string alphabets and grid characters, plus `sorted` and `distinct` preconditions, from the statement. Reports parameters it can't generate (`unsupported`) instead of guessing. |
| `generateInput(plan, n, shape, seed)`                                      | One input in LeetCode JSON, in signature order. Deterministic for a seed.                                                                                                                                                                                                                                                                                        |
| `Rng`                                                                      | Seeded mulberry32 PRNG.                                                                                                                                                                                                                                                                                                                                          |
| `SHAPE_LABEL`                                                              | Plain-English names for shapes.                                                                                                                                                                                                                                                                                                                                  |

**Shapes:**

- Integer arrays: random, sorted, reversed, all equal, few distinct.
- Strings: random, one repeated character.
- Trees: random, line-shaped, balanced.
- Linked lists: random, sorted.
- Grids: random, all equal.
- Ints used as n: the value itself.

**Choosing the size parameter:**

- When every container is tiny (≤ 64) but an int is large (`amount <= 10^4`), the int is the one that scales.
- Otherwise it's the container tied to the budget's size variable.
- The user can override the choice.

## Tests

15 unit tests: Two Sum, `k <= n`, `climbStairs(n)`, sorted preconditions, alphabets, grids, clamping, every shape, and LeetCode tree encoding.

## Limitations

- Graph inputs (edge lists that must be valid) aren't generated yet; they arrive with the graph samples.
- One parameter scales at a time: for an O(n·m) solution, m stays fixed (or follows n if a constraint ties them).
- Preconditions are read from the statement's wording. Unstated ones (e.g. "connected") can be violated; the analysis then reports the error and says why it might have happened.
