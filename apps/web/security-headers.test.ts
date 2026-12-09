import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { productionHeaders } from './security-headers';

interface VercelConfig {
  headers: { source: string; headers: { key: string; value: string }[] }[];
}

describe('security headers', () => {
  it('vercel.json serves exactly the headers the preview server uses', () => {
    const config = JSON.parse(
      readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'),
    ) as VercelConfig;
    const all = config.headers.find((h) => h.source === '/(.*)');
    expect(all).toBeDefined();
    const fromVercel = Object.fromEntries(all!.headers.map((h) => [h.key, h.value]));
    expect(fromVercel).toEqual(productionHeaders);
  });

  it('keeps user code from reaching other origins', () => {
    expect(productionHeaders['Content-Security-Policy']).toContain("connect-src 'self'");
  });
});
