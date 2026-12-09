import { describe, expect, it } from 'vitest';
import { formatBytes, formatSeconds, preview } from './format';

describe('format', () => {
  it('formats seconds across scales', () => {
    expect(formatSeconds(0.000012)).toBe('12 µs');
    expect(formatSeconds(0.0034)).toBe('3.4 ms');
    expect(formatSeconds(2.5)).toBe('2.5 s');
    expect(formatSeconds(95)).toBe('1.6 min');
    expect(formatSeconds(0.0001)).toBe('100 µs');
    expect(formatSeconds(1)).toBe('1 s');
  });

  it('formats bytes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(13.4 * 1024 * 1024)).toBe('13.4 MB');
  });

  it('truncates previews', () => {
    expect(
      preview(
        Array.from({ length: 100 }, (_, i) => i),
        20,
      ),
    ).toHaveLength(20);
  });
});
