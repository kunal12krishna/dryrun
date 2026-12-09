import { describe, expect, it } from 'vitest';
import { MAX_LEFT_FRACTION, MIN_LEFT_FRACTION, useApp } from './store';

describe('store', () => {
  it('clamps the panel split', () => {
    useApp.getState().setLeftFraction(0.05);
    expect(useApp.getState().leftFraction).toBe(MIN_LEFT_FRACTION);
    useApp.getState().setLeftFraction(0.99);
    expect(useApp.getState().leftFraction).toBe(MAX_LEFT_FRACTION);
  });

  it('keeps a separate draft per language', () => {
    useApp.getState().setCode('cpp', 'int x;');
    useApp.getState().setCode('python', 'x = 1');
    expect(useApp.getState().code).toEqual({ cpp: 'int x;', python: 'x = 1' });
  });

  it('opens at most one dialog at a time', () => {
    useApp.getState().setPaletteOpen(true);
    useApp.getState().setShortcutsOpen(true);
    expect(useApp.getState()).toMatchObject({ paletteOpen: false, shortcutsOpen: true });
  });
});
