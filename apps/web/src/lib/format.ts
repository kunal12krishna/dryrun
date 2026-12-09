export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** 0.000012 -> "12 µs", 0.0034 -> "3.4 ms", 2.5 -> "2.5 s", 95 -> "1.6 min". */
export function formatSeconds(s: number): string {
  if (!Number.isFinite(s)) return '∞';
  // Number(…toPrecision(2)) keeps two significant digits without exponent notation (100, not 1.0e+2).
  const fmt = (x: number) => String(Number(x.toPrecision(2)));
  if (s < 1e-3) return `${fmt(s * 1e6)} µs`;
  if (s < 1) return `${fmt(s * 1e3)} ms`;
  if (s < 60) return `${fmt(s)} s`;
  if (s < 3600) return `${fmt(s / 60)} min`;
  if (s < 86400) return `${fmt(s / 3600)} h`;
  return `${fmt(s / 86400)} days`;
}

export function formatCount(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toPrecision(3)}B`;
  if (n >= 1e6) return `${(n / 1e6).toPrecision(3)}M`;
  if (n >= 1e4) return `${(n / 1e3).toPrecision(3)}k`;
  return Math.round(n).toLocaleString('en-US');
}

export function formatN(n: number): string {
  return n.toLocaleString('en-US');
}

/** Compact JSON for inline display, truncated. */
export function preview(value: unknown, max = 80): string {
  const text = value === undefined ? 'undefined' : JSON.stringify(value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
