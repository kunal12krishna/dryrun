# ADR 003: Cross-origin isolation and self-hosting

**Status:** accepted (M0) · **Date:** 2026-12-09

## Context

Three things later milestones need only work when the page is _cross-origin isolated_ (`window.crossOriginIsolated === true`):

1. `SharedArrayBuffer`, which in-browser wasm toolchains commonly require (C++, M2).
2. Pyodide's interrupt buffer, which stops runaway Python with a `KeyboardInterrupt` instead of killing the worker and reloading Pyodide (M1).
3. Finer `performance.now()` resolution, which the complexity detector's timings depend on (M1).

Isolation requires two response headers, and with `COEP: require-corp` every subresource must be same-origin or opt in with CORP/CORS.

User code also runs in workers on our origin. A share link carries someone else's code, so the page should limit what that code can reach.

## Decision

- Serve `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` on every response, in dev, preview and production.
- **Self-host everything:** fonts via `@fontsource-variable/*`, and Pyodide and the clang toolchain from our own origin when they arrive. No CDNs.
- Serve a Content Security Policy in preview and production with `connect-src 'self'`, so code running in a worker cannot send data to another origin. `script-src` allows `'wasm-unsafe-eval'` (wasm compilation) and nothing looser. The dev server skips CSP because Vite's hot reload injects inline scripts.
- `apps/web/security-headers.ts` is the single source of truth. `vite.config.ts` imports it, and a unit test fails if `vercel.json` drifts from it.

## Consequences

- An e2e test asserts `crossOriginIsolated === true` and checks the CSP header on the built app.
- Every future asset (Pyodide, clang sysroot, ONNX model) ships in our deployment. M0.5 must check Vercel's static file size limits against the clang toolchain.
- Embedding third-party iframes or scripts is impossible without revisiting this ADR. That is intended.
- If Pyodide or the chosen toolchain needs `'unsafe-eval'`, M1/M2 amends this ADR with the reason instead of loosening CSP silently.
- **Done in M1:** once Pyodide has loaded, the Python worker replaces `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `importScripts`, `BroadcastChannel`, `indexedDB` and `caches` with functions that throw. It also keeps a private handle to `postMessage`, so user code can't forge RPC replies. An e2e test checks that `js.fetch(…)` from Python fails. Still to do: never auto-running code from a share link (M7). CSP is the backstop, not the only layer.
- Pyodide is served from `/runtimes/pyodide/<version>/`, with `Cache-Control: immutable` on Vercel and a size manifest for progress. The C++ toolchain will follow the same pattern (ADR 001).
