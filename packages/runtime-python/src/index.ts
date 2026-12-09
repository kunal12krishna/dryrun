/**
 * @dryrun/runtime-python: Python in the browser. Pyodide runs in a Web Worker behind a typed
 * RPC; the main thread uses `PythonRuntime`. The tracer (`sys.settrace`) arrives in M3.
 *
 * Subpaths: `./harness` (Pyodide-side logic, also used by Node tests), `./worker` (the worker).
 */
export { PythonRuntime, type PythonRuntimeOptions } from './client';
export { FATAL_ERROR, type PythonApi } from './protocol';
