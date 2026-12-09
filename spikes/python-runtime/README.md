# Spike: Pyodide behaviour in a worker (M1)

Measures what the Python runtime design depends on: load time, timer resolution, interrupts,
and recursion depth (plain and through `functools.cache`), with and without JSPI.
Run: `node ../cpp-runtime/browser/server.mjs` is not reused; use `node server.mjs` here, then `ENGINE=chromium node run.mjs`.
