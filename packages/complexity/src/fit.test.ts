import type { ComplexityClass } from '@dryrun/core';
import { describe, expect, it } from 'vitest';
import { fitComplexity, growth, predict } from './fit';

/** Deterministic noise so the test is stable. */
function noisy(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}

const ladder = (from: number, to: number) => {
  const out: number[] = [];
  for (let n = from; n <= to; n *= 2) out.push(n);
  return out;
};

function synth(cls: ComplexityClass, sizes: number[], noise: number, seed = 1, overhead = 0) {
  const r = noisy(seed);
  return sizes.map((n) => ({
    n,
    y: (1e-8 * growth(cls, n) + overhead) * (1 + noise * (2 * r() - 1)),
  }));
}

describe('fitComplexity on synthetic curves', () => {
  const cases: [ComplexityClass, number[]][] = [
    ['1', ladder(64, 65536)],
    ['log n', ladder(64, 1 << 20)],
    ['n', ladder(64, 1 << 17)],
    ['n log n', ladder(64, 1 << 17)],
    ['n^2', ladder(64, 8192)],
    ['n^3', ladder(16, 1024)],
    ['2^n', [10, 12, 14, 16, 18, 20, 22, 24]],
  ];

  it.each(cases)('recovers %s with 5%% noise', (cls, sizes) => {
    for (const seed of [1, 2, 3]) {
      const fit = fitComplexity(synth(cls, sizes, 0.05, seed));
      expect(fit.tieGroup, `seed ${seed}: best ${fit.best.cls}`).toContain(cls);
    }
  });

  it.each(cases)('picks %s exactly with 1%% noise', (cls, sizes) => {
    expect(fitComplexity(synth(cls, sizes, 0.01)).best.cls).toBe(cls);
  });

  it('copes with a fixed per-call overhead', () => {
    const fit = fitComplexity(synth('n', ladder(64, 1 << 17), 0.03, 4, 5e-6));
    expect(fit.best.cls).toBe('n');
  });

  it('separates n from n² decisively', () => {
    const fit = fitComplexity(synth('n^2', ladder(64, 8192), 0.05));
    expect(fit.tieGroup).not.toContain('n');
    expect(fit.confidence).toBeGreaterThan(0.5);
  });

  it('flags too few points as inconclusive', () => {
    const fit = fitComplexity(synth('n', [64, 128, 256], 0.01));
    expect(fit.inconclusive).toBe(true);
    expect(fit.reason).toMatch(/at least 4/);
  });

  it('treats flat noisy timings as constant time', () => {
    const r = noisy(9);
    const pts = ladder(64, 1 << 15).map((n) => ({ n, y: 1e-4 * (0.8 + 0.4 * r()) }));
    expect(fitComplexity(pts).best.cls).toBe('1');
  });

  it('reports lower confidence when timings are very noisy', () => {
    const sizes = ladder(64, 1 << 16);
    const clean = fitComplexity(synth('n log n', sizes, 0.01));
    const rough = fitComplexity(synth('n log n', sizes, 0.6, 5));
    expect(rough.confidence).toBeLessThan(clean.confidence);
  });

  it('predicts by extrapolating the fitted model', () => {
    const fit = fitComplexity(synth('n^2', ladder(64, 4096), 0));
    expect(predict(fit.best, 1e5) / 1e-8 / 1e10).toBeCloseTo(1, 2);
  });
});
