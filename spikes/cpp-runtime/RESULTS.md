# Spike results (2026-12-09)

Machine: Apple Silicon Mac, macOS 27, Node 24.5. Browsers: Playwright's Chromium 159, Firefox 159, WebKit 27.2.
Flags: `-std=gnu++17 -O2`, our `bits/stdc++.h` shim, 64 MB wasm shadow stack.

## Candidates

| Candidate                     | Version                | Updated                 | License                                            | Verdict                                                                                                                                                                         |
| ----------------------------- | ---------------------- | ----------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@yowasp/clang`               | LLVM 22 (git snapshot) | 2026-11                 | ISC; LLVM is Apache-2.0 WITH LLVM-exception        | **Chosen**, with the wasi-sdk-34 sysroot                                                                                                                                        |
| `@live-codes/clang-wasm`      | Clang 22.1.8           | 2026-09 (first release) | MIT; same upstream licenses                        | Runner-up                                                                                                                                                                       |
| `@wasmer/sdk` + clang package | 0.19                   | 2026-10                 | License metadata unclear (`NOASSERTION` on GitHub) | Not benchmarked in the time box. Its usual flow pulls packages from Wasmer's registry, so self-hosting (ADR 003) would need extra work, and the license must be clarified first |
| binji `wasm-clang`            | ~LLVM 8                | 2023-12 (last push)     | Apache-2.0                                         | Rejected: unmaintained                                                                                                                                                          |

## Corpus (10 files, outputs checked against native clang)

two-sum with `unordered_map` · Dijkstra with `priority_queue<…, greater<>>` and structured bindings · recursive `function<>` lambda and `auto&& self` lambda · DP grid with `#define int long long` / `signed main` · sliding window on `array<int,256>` · **99-line** segment tree + Fenwick + convex hull with templates and operator overloads · `stable_sort`/`multiset`/`map`/`stringstream`/`lower_bound` · DFS 100 000 deep · `try`/`catch` and `vector::at` · fast stdin with `bitset`, `gcd`, `__builtin_popcountll`, `iomanip`.

## Node (V8), warm compile+link, median of 3

| File          | YoWASP, own sysroot (no EH) | live-codes (no EH)       | YoWASP + wasi-sdk-34 EH sysroot | … + PCH + strip |
| ------------- | --------------------------- | ------------------------ | ------------------------------- | --------------- |
| 01 two-sum    | 1260 ms ✓                   | 950 ms ✓                 | 1577 ms ✓                       | **629 ms** ✓    |
| 02 dijkstra   | 1258 ✓                      | 940 ✓                    | 1691 ✓                          | **740** ✓       |
| 03 lambdas    | 1153 ✓                      | 834 ✓                    | 1561 ✓                          | **637** ✓       |
| 04 dp grid    | 1120 ✓                      | 836 ✓                    | 1563 ✓                          | **601** ✓       |
| 05 window     | 1013 ✓                      | 792 ✓                    | 1341 ✓                          | **494** ✓       |
| 06 99 lines   | 1424 ✓                      | 1182 ✓                   | 1883 ✓                          | **914** ✓       |
| 07 sort/maps  | 1976 ✓                      | 1180 ✓                   | 2091 ✓                          | **1111** ✓      |
| 08 depth 1e5  | stack overflow              | crashes the host process | stack overflow                  | stack overflow  |
| 09 exceptions | ✗ won't compile             | ✗ won't compile          | **✓**                           | **✓**           |
| 10 stdin/misc | 1208 ✓                      | 888 ✓                    | 1631 ✓                          | **703** ✓       |
| Output size   | ~600 KB                     | —                        | ~3.2 MB                         | **~260 KB**     |

## Browser, in a module Web Worker, cross-origin isolated, production CSP

YoWASP + EH sysroot + PCH (built in the worker) + strip. Assets served from localhost, so download time is excluded.

|                                 | Chromium 159     | Firefox 159      | WebKit 27.2      |
| ------------------------------- | ---------------- | ---------------- | ---------------- |
| Corpus passing                  | 9/10 (08: stack) | 9/10 (08: stack) | 9/10 (08: stack) |
| Exceptions (09)                 | ✓                | ✓                | ✓                |
| Compile+link per file           | 0.44–1.07 s      | 0.59–1.56 s      | 0.59–1.31 s      |
| Toolchain instantiate           | 0.3 s            | 1.4 s            | 0.7 s            |
| PCH build (once)                | 5.4 s            | 6.5 s            | 8.1 s            |
| Max DFS depth (-O2)             | 5 469            | 32 566           | 8 339            |
| … under JSPI                    | 15 723           | 32 756           | 8 323            |
| Console errors / CSP violations | none             | none             | none             |

## Download (gzip -9, served pre-compressed)

| Asset                                                             | Raw        | gzip        |
| ----------------------------------------------------------------- | ---------- | ----------- |
| `llvm.core.wasm` (clang + lld)                                    | 71.0 MB    | 21.4 MB     |
| YoWASP resources, pruned to clang's builtin headers + compiler-rt | 8.3 MB     | 0.8 MB      |
| wasi-sdk-34 sysroot, `wasm32-wasip1`, EH variant only             | 27.4 MB    | 6.0 MB      |
| **Total first download**                                          | **107 MB** | **≈ 28 MB** |
| PCH for `bits/stdc++.h` (if shipped instead of built)             | 16.8 MB    | 10.5 MB     |
