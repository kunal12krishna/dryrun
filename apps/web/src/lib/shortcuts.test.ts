import { describe, expect, it } from 'vitest';
import { matchesShortcut, shortcutLabel } from './shortcuts';

const key = (
  k: string,
  mods: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey', boolean>> = {},
) => ({
  key: k,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe('matchesShortcut', () => {
  it('maps Mod to ⌘ on Apple and Ctrl elsewhere', () => {
    expect(matchesShortcut(key('k', { metaKey: true }), 'Mod+K', true)).toBe(true);
    expect(matchesShortcut(key('k', { ctrlKey: true }), 'Mod+K', true)).toBe(false);
    expect(matchesShortcut(key('k', { ctrlKey: true }), 'Mod+K', false)).toBe(true);
  });

  it('requires the modifier to be absent for plain keys', () => {
    expect(matchesShortcut(key('f'), 'F', true)).toBe(true);
    expect(matchesShortcut(key('f', { metaKey: true }), 'F', true)).toBe(false);
  });

  it('treats symbols that need Shift as plain keys', () => {
    expect(matchesShortcut(key('?', { shiftKey: true }), '?', true)).toBe(true);
  });

  it('understands named keys', () => {
    expect(matchesShortcut(key(' '), 'Space', true)).toBe(true);
    expect(matchesShortcut(key('Enter', { metaKey: true }), 'Mod+Enter', true)).toBe(true);
    expect(
      matchesShortcut(key('Enter', { metaKey: true, shiftKey: true }), 'Mod+Enter', true),
    ).toBe(false);
  });
});

describe('shortcutLabel', () => {
  it('uses platform symbols', () => {
    expect(shortcutLabel('Mod+Enter', true)).toEqual(['⌘', '↵']);
    expect(shortcutLabel('Mod+K', false)).toEqual(['Ctrl', 'K']);
  });
});
