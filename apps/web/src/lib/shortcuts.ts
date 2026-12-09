/**
 * Keyboard shortcut definitions. `keys` uses `Mod` for ⌘ on Apple platforms and Ctrl elsewhere.
 */
export interface ShortcutSpec {
  /** e.g. 'Mod+K', 'Mod+Enter', '?', 'Space', 'ArrowLeft', '[', 'F' */
  keys: string;
  /** Plain-key shortcuts are ignored while typing in the editor or a text field. */
  allowInText?: boolean;
}

interface KeyLike {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

const KEY_ALIASES: Record<string, string> = { Space: ' ' };

export function matchesShortcut(event: KeyLike, keys: string, apple: boolean): boolean {
  const parts = keys.split('+');
  const key = parts.pop() ?? '';
  const wantMod = parts.includes('Mod');
  const wantShift = parts.includes('Shift');
  const wantAlt = parts.includes('Alt');

  const mod = apple ? event.metaKey : event.ctrlKey;
  const otherMod = apple ? event.ctrlKey : event.metaKey;
  if (mod !== wantMod || otherMod || event.altKey !== wantAlt) return false;

  const expected = KEY_ALIASES[key] ?? key;
  // Printable symbols like '?' already encode Shift, so only check Shift for named keys.
  if (expected.length > 1 && event.shiftKey !== wantShift) return false;
  return event.key.toLowerCase() === expected.toLowerCase();
}

/** Human label for display, e.g. 'Mod+Enter' -> ['⌘', '↵'] on a Mac. */
export function shortcutLabel(keys: string, apple: boolean): string[] {
  const names: Record<string, string> = {
    Mod: apple ? '⌘' : 'Ctrl',
    Shift: '⇧',
    Alt: apple ? '⌥' : 'Alt',
    Enter: '↵',
    ArrowLeft: '←',
    ArrowRight: '→',
    Space: 'Space',
    Escape: 'Esc',
  };
  return keys.split('+').map((k) => names[k] ?? k.toUpperCase());
}
