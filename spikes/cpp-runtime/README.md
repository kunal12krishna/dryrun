# Spike: C++ in the browser (M0.5)

Throwaway code that answered one question: can a maintained in-browser clang compile typical
competitive-programming C++ fast enough, at an acceptable download size, inside a Web Worker?
The decision is in [ADR 001](../../docs/decisions/001-cpp-runtime.md); the numbers are in [RESULTS.md](RESULTS.md).

This folder is not part of the pnpm workspace and nothing in the app imports it.

## Reproduce

```bash
cd spikes/cpp-runtime
npm install                                  # @yowasp/clang, @live-codes/clang-wasm
# wasi-sdk-34 sysroot (exception-enabled libc++), ~114 MB download:
gh release download wasi-sdk-34 -R WebAssembly/wasi-sdk -p 'wasi-sysroot-34.0.tar.gz' -D /tmp/wasi && tar xzf /tmp/wasi/wasi-sysroot-34.0.tar.gz -C /tmp/wasi
# expected/ is committed. To regenerate it with a native clang:
#   for f in corpus/*.cpp; do b=$(basename $f .cpp); clang++ -std=gnu++17 -O2 -Ishim $f -o native/$b
#     ./native/$b < ${f%.cpp}.stdin > expected/$b.out 2>/dev/null || ./native/$b > expected/$b.out; done

node bench-yowasp.mjs                                   # YoWASP, its own sysroot (no exceptions)
SKIP=08_deep_recursion node bench-livecodes.mjs         # live-codes (08 crashes the process)
SYSROOT=/tmp/wasi/wasi-sysroot-34.0 node --experimental-wasm-exnref bench-yowasp-eh.mjs   # YoWASP + eh sysroot
SYSROOT=/tmp/wasi/wasi-sysroot-34.0 node --experimental-wasm-exnref exp-pch.mjs           # PCH + strip

# Browser: pruned sysroot tar in assets/, then
node browser/server.mjs &                               # production headers (COOP/COEP/CSP)
ENGINE=chromium node browser/run.mjs                    # also: firefox, webkit
```

`corpus/` holds the ten test programs, `expected/` their output from native Apple clang 21,
and `shim/bits/stdc++.h` the header that stands in for libstdc++'s.
