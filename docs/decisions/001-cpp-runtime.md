# ADR 001: C++ runtime

**Status:** accepted (Kunal, 2026-12-09) · **Date:** 2026-12-09

## Context

Dryrun must compile and run user C++ in the browser (spec §5.3), in a Web Worker, for free. The plan's kill criterion: if nothing compiles typical contest C++ in under ~5 s per file after warm-up, with a first download under ~60 MB compressed, fall back to an optional local runner.

The time-boxed spike ([`spikes/cpp-runtime`](../../spikes/cpp-runtime), [full results](../../spikes/cpp-runtime/RESULTS.md)) tested four candidates on ten contest-style programs whose output was checked against native clang. It ran in Node and in real module Web Workers in Chromium, Firefox and WebKit, with our production COOP/COEP and CSP headers.

## Decision

**Use [`@yowasp/clang`](https://github.com/YoWASP/clang) (LLVM 22) with the C++ standard library from the official [wasi-sdk-34](https://github.com/WebAssembly/wasi-sdk) sysroot, in its exception-enabled variant.** Both are self-hosted (ADR 003). An in-browser option passes the criteria, so the local runner is not built.

| Criterion                                | Result                                                                                                                                                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Compiles typical contest C++17           | 9/10 corpus files in all three engines, output identical to native. The 10th is a 100 000-deep DFS that hits the browser's stack limit (below), not a compiler gap.                                                 |
| `<bits/stdc++.h>`                        | Works through our shim header (libc++ has no such file).                                                                                                                                                            |
| Exceptions (`try`/`catch`, `vector::at`) | Work, via the wasi-sdk EH libc++ and standard wasm exception handling (`exnref`), in Chromium 159, Firefox 159 and WebKit 27.                                                                                       |
| First download                           | ≈ 28 MB gzip (clang+lld 21.4, sysroot 6.0, builtins 0.8). Cached after the first visit.                                                                                                                             |
| Compile a 100-line file                  | 0.9 s (Chromium), 1.3 s (Firefox), 1.1 s (WebKit), using a precompiled `bits/stdc++.h`. Other corpus files: 0.44–1.56 s.                                                                                            |
| Works in a Web Worker                    | Yes, as a module worker. Needs no `SharedArrayBuffer` and no JSPI. No CSP violations under ADR 003's policy.                                                                                                        |
| License                                  | ISC (YoWASP glue); Apache-2.0 WITH LLVM-exception (LLVM, libc++, wasi-sdk), with MIT/CC0 parts in wasi-libc. All permissive, compatible with our MIT license; attribution goes in a THIRD_PARTY_NOTICES file in M2. |

### Loading rules (Kunal's conditions for acceptance)

1. **Downloaded only when needed.** Nothing C++ is fetched until the user switches the language to C++ (or opens a C++ sample or share link). Python users never pay for it.
2. **Real progress.** The UI shows bytes received out of the known total for each file, from a size manifest generated at build time, plus an ETA. No fake spinners.
3. **Cached after the first load.** A service worker serves versioned toolchain files cache-first from Cache Storage, so later visits load from disk with no download. The cache key includes the toolchain version, and old versions are deleted on upgrade.

M2's e2e tests check all three: no toolchain requests while in Python, progress events on switching, and zero network bytes for the toolchain on reload.

### How the build works (M2)

- **Toolchain files.** We serve `llvm.core.wasm` and a pruned resource bundle (clang's builtin headers and compiler-rt only), plus a pruned sysroot tar (`wasm32-wasip1`, EH variant only). All are gzipped at build time and inflated in the worker with `DecompressionStream`, so we don't depend on how the host compresses responses.
- **Flags.** `-std=gnu++17 -O2 -fwasm-exceptions -mllvm -wasm-use-legacy-eh=false`, explicit `-isystem` paths for the EH libc++ headers (YoWASP's driver predates wasi-sdk's eh/noeh layout), `-lunwind`, `-Wl,--gc-sections,--strip-all`, and a 64 MB shadow stack. Output is about 260 KB per program.
- **Precompiled header.** Built in the worker on first C++ use (5–8 s, once) and cached in Cache Storage, keyed by toolchain version. Until it's ready, compiles skip it and take about 1.3–2.1 s. Shipping it prebuilt would add 10.5 MB to the download.
- **Two builds per solution,** as the spec requires: an untouched build for timing and an instrumented build for tracing (M4). Each is about 0.5–1 s.
- **Workers (ADR 004).** A long-lived compile worker holds clang. Programs run in a separate, killable run worker with `@bjorn3/browser_wasi_shim` (MIT OR Apache-2.0).

## Why not the runner-up

`@live-codes/clang-wasm` was about 20–30% faster per compile without exceptions and has a friendlier API. It lost on these points:

- **No exceptions.** Its sysroot has only the no-EH libc++.
- **No compiler driver.** It calls clang's frontend directly with a fixed link line, so swapping the sysroot or adding a PCH means working around its design.
- **Young project.** First published in September 2026.
- **Fragile failures.** It crashed when given a file before its first compile, and a stack overflow in user code took down the whole host process instead of reporting an error.

YoWASP is a full clang driver: any flag and any link line work as they would on a desktop.

## Consequences and limitations

- **Deep recursion is the real limit, and it's the browser's, not the compiler's.** Each wasm call uses the engine's own stack, which page code can't resize. Measured maximum DFS depth in a worker: about 5 500 in Chromium, 8 300 in WebKit and 32 500 in Firefox. LeetCode's native stack allows roughly 100 000.
  - JSPI (running wasm on a separate, growable stack) raises Chromium to about 15 700, which helps but doesn't close the gap.
  - The same limit will apply to Python in Pyodide.
  - How we handle it, in both languages: see [ADR 009](009-recursion-limits.md). We probe the real limit, use JSPI where available, explain overflows plainly, and stop the complexity ladder early with an "extrapolated" label.
  - The optional local runner is deferred to the post-M8 ideas list (Kunal, 2026-12-09).
- **Exceptions need current engines** (standard `exnref`). It's verified on today's Chromium, Firefox and WebKit. The app will feature-detect it and explain if a browser lacks it, rather than miscompiling.
- **About 28 MB to download, once,** with an honest progress bar (spec §8). The toolchain uses a few hundred MB of memory while loaded, which is why it lives in one long-lived worker.
- **Hosting.** The largest file is 21.4 MB gzipped. Vercel's per-file limits must be confirmed on the first deploy; the fallback is splitting the file into chunks under 20 MB, which works on any static host.
- **Diagnostics** come from a real clang 22, so M2 can parse `file:line:col: error:` lines into CodeMirror diagnostics directly.

## Revisit when

- LLVM 23 makes the dual eh/noeh sysroot the default. YoWASP's driver may then find the headers without our explicit `-isystem` flags.
- JSPI stack growth or engine stack sizes change enough to matter for deep recursion.
