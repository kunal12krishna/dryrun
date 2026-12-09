import type { RunOutcome } from '@dryrun/core';

/** Plain-English explanations of run outcomes (ADR 009 for recursion). */
export function describeOutcome(o: RunOutcome, browserStackDepth?: number): string {
  switch (o.kind) {
    case 'ok':
      return 'Finished.';
    case 'runtime-error':
      return o.line !== undefined ? `${o.message} (line ${o.line})` : o.message;
    case 'timeout':
      return `Stopped after ${(o.limitMs / 1000).toFixed(0)} s. Look for a loop that never ends, or an input that's too large for this approach.`;
    case 'recursion':
      if (o.source === 'language-limit') {
        return `Recursion went past Python's limit${o.limit ? ` of ${o.limit.toLocaleString('en-US')} calls` : ''}. If your solution needs to go deeper, raise it with sys.setrecursionlimit(…).`;
      }
      return `Your recursion went deeper than this browser allows${
        (o.limit ?? browserStackDepth)
          ? ` (about ${(o.limit ?? browserStackDepth ?? 0).toLocaleString('en-US')} calls here, for recursion that passes through generators or other C code)`
          : ''
      }. On LeetCode the limit is much higher, so this may still pass there.`;
    case 'crashed':
      return `Python stopped unexpectedly and was restarted: ${o.message}`;
  }
}
