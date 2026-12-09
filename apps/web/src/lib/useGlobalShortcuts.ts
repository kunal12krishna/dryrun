import { useEffect, useRef } from 'react';
import { executeCommand, type Command } from '../commands';
import { useApp } from '../state/store';
import { isApple } from './platform';
import { matchesShortcut } from './shortcuts';

function isTextContext(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.closest('input, textarea, select, [contenteditable]') !== null
  );
}

/** Widgets that already use plain keys: Space presses a button, arrows move between tabs. */
function isKeyboardWidget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.closest(
      'button, a[href], [role="tab"], [role="separator"], [role="slider"], [role="option"]',
    ) !== null
  );
}

/**
 * One capture-phase keydown listener for every app shortcut. Capture phase runs before
 * CodeMirror's own keymap, so ⌘↵ means "run" even inside the editor.
 */
export function useGlobalShortcuts(commands: Command[]) {
  const latest = useRef(commands);
  useEffect(() => {
    latest.current = commands;
  }, [commands]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { paletteOpen, shortcutsOpen, pasteOpen, samplesOpen, setPaletteOpen } =
        useApp.getState();

      if (matchesShortcut(event, 'Mod+K', isApple)) {
        event.preventDefault();
        event.stopPropagation();
        setPaletteOpen(!paletteOpen);
        return;
      }
      // Dialogs own the keyboard while open.
      if (paletteOpen || shortcutsOpen || pasteOpen || samplesOpen || event.repeat) return;

      const inText = isTextContext(event.target);
      const inWidget = isKeyboardWidget(event.target);
      for (const command of latest.current) {
        if (!command.shortcut) continue;
        if (inText && !command.allowInText) continue;
        const isModShortcut = command.shortcut.startsWith('Mod+');
        if (inWidget && !isModShortcut && command.shortcut !== '?') continue;
        if (command.when && !command.when()) continue;
        if (!matchesShortcut(event, command.shortcut, isApple)) continue;
        event.preventDefault();
        event.stopPropagation();
        executeCommand(command);
        return;
      }
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, []);
}
