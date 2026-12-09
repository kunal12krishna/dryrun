/**
 * HTTP headers for every response. One source of truth: the Vite dev and preview servers
 * import this file, and a unit test checks that vercel.json matches it. See ADR 003.
 */

/** Cross-origin isolation: enables SharedArrayBuffer (wasm toolchains, Pyodide interrupts)
 * and finer timers (complexity measurement). Requires every asset to be same-origin. */
export const crossOriginIsolationHeaders: Record<string, string> = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

/**
 * Content Security Policy for built assets. Not applied by the dev server, because Vite's
 * hot reload injects inline scripts.
 * - `wasm-unsafe-eval`: needed to compile WebAssembly (Pyodide, clang) and nothing else.
 * - `style-src 'unsafe-inline'`: CodeMirror injects its own <style> elements.
 * - `connect-src 'self'`: user code in a worker cannot send data anywhere else.
 */
export const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

export const productionHeaders: Record<string, string> = {
  ...crossOriginIsolationHeaders,
  'Content-Security-Policy': contentSecurityPolicy,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
