import { useMemo, useState } from 'react';
import { executeCommand, pendingMilestone, type Command } from '../commands';
import { fuzzyFilter } from '../lib/fuzzy';
import { useApp } from '../state/store';
import { Dialog } from './Dialog';
import { Kbd } from './Kbd';
import styles from './CommandPalette.module.css';

export function CommandPalette({ commands }: { commands: Command[] }) {
  const open = useApp((s) => s.paletteOpen);
  const setOpen = useApp((s) => s.setPaletteOpen);
  if (!open) return null;
  return <Palette commands={commands} onClose={() => setOpen(false)} />;
}

function Palette({ commands, onClose }: { commands: Command[]; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const results = useMemo(() => fuzzyFilter(commands, query, (c) => c.title), [commands, query]);
  const active = results[Math.min(selected, results.length - 1)];

  const run = (command: Command) => {
    onClose();
    // Run after the dialog has unmounted and restored focus, so commands that move focus
    // (e.g. "Focus editor") get the last word.
    setTimeout(() => executeCommand(command), 0);
  };

  return (
    <Dialog label="Command palette" onClose={onClose}>
      <input
        className={styles.input}
        placeholder="Type a command"
        value={query}
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-autocomplete="list"
        aria-activedescendant={active ? `cmd-${active.id}` : undefined}
        onChange={(e) => {
          setQuery(e.target.value);
          setSelected(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSelected((i) => Math.min(i + 1, results.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSelected((i) => Math.max(i - 1, 0));
          } else if (e.key === 'Enter' && active) {
            e.preventDefault();
            run(active);
          }
        }}
      />
      <ul id="palette-list" role="listbox" aria-label="Commands" className={styles.list}>
        {results.length === 0 && <li className={styles.empty}>No command matches “{query}”.</li>}
        {results.map((command, i) => {
          const milestone = pendingMilestone(command);
          return (
            <li
              key={command.id}
              id={`cmd-${command.id}`}
              role="option"
              aria-selected={command === active}
              aria-disabled={milestone ? true : undefined}
              className={styles.item}
              onMouseMove={() => setSelected(i)}
              onClick={() => run(command)}
            >
              <span className={milestone ? styles.pendingTitle : undefined}>{command.title}</span>
              <span className={styles.meta}>
                {milestone ? <span className={styles.soon}>Coming in {milestone}</span> : null}
                {command.shortcut ? <Kbd keys={command.shortcut} /> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
