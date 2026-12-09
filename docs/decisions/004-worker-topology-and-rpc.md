# ADR 004: Worker topology and RPC

**Status:** accepted (M0) · **Date:** 2026-12-09

## Context

The main thread must never block for more than 50 ms (spec §10). Executing user code, compiling C++, parsing with tree-sitter, fitting curves and aligning 20k-step traces are all slower than that, and user code can loop forever.

## Decision

**Topology.** The main thread only renders. Work runs in dedicated workers, each created on first use:

| Worker      | Owns                                              | Lifetime                                                                    |
| ----------- | ------------------------------------------------- | --------------------------------------------------------------------------- |
| Python      | Pyodide: execute, trace, time                     | Long-lived. Restarted after a hard timeout.                                 |
| C++ compile | clang→wasm toolchain                              | Long-lived (the toolchain is expensive to load).                            |
| C++ run     | Instantiates compiled modules with a WASI shim    | Killable per run, so a stuck program never takes the compiler down with it. |
| Parse       | web-tree-sitter grammars                          | Long-lived.                                                                 |
| Analysis    | Curve fitting, trace alignment, animator pipeline | Long-lived.                                                                 |

**RPC.** `@dryrun/core` provides `expose(endpoint, handlers)` for workers and `createClient(endpoint)` for callers. An API is a type mapping method names to `MethodSpec<Params, Result, Event>`, so calls are typed end to end without code generation. A call can stream events (load progress, stress-test counts) before it resolves, and can be cancelled with an `AbortSignal`.

**Two levels of cancellation.**

1. _Cooperative:_ the client sends `cancel` and the handler sees `ctx.signal.aborted`. This covers our own long loops (size ladders, stress tests).
2. _Hard:_ user code that never yields can't observe a signal. The runtime layer (M1) owns the `Worker` object, and on timeout it terminates the worker, rejects pending calls with `client.dispose(reason)`, and spawns a fresh one. Python first tries Pyodide's interrupt buffer (ADR 003), which avoids reloading Pyodide.

## Why not Comlink

Comlink is small and proven, but it proxies arbitrary objects and functions. That makes it easy to leak a main-thread callback into the worker that untrusted user code could then reach. Explicit, data-only messages are easier to reason about and to test (8 unit tests over a real `MessageChannel`). The implementation is about 200 lines.

## Consequences

- Every message must be structured-cloneable. Large buffers (traces) use `transfer`.
- Each runtime package exports its API type, so the app and the worker can't drift apart.
