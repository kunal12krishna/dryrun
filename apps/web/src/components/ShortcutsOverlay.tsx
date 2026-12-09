import { comingIn, isAvailable } from '@dryrun/core';
import { useApp } from '../state/store';
import { Dialog } from './Dialog';
import { Kbd } from './Kbd';
import styles from './ShortcutsOverlay.module.css';

const GENERAL: [string, string][] = [
  ['Mod+K', 'Open the command palette'],
  ['Mod+Enter', 'Run examples'],
  ['?', 'Show this list'],
  ['Escape', 'Close a dialog'],
];

const PLAYBACK: [string, string][] = [
  ['Space', 'Play or pause'],
  ['ArrowLeft', 'Step back'],
  ['ArrowRight', 'Step forward'],
  ['[', 'Slower'],
  [']', 'Faster'],
  ['F', 'Fullscreen canvas'],
];

export function ShortcutsOverlay() {
  const open = useApp((s) => s.shortcutsOpen);
  const setOpen = useApp((s) => s.setShortcutsOpen);
  if (!open) return null;

  return (
    <Dialog label="Keyboard shortcuts" onClose={() => setOpen(false)} width={440}>
      <div className={styles.body}>
        <h2 className={styles.title}>Keyboard shortcuts</h2>
        <ShortcutList rows={GENERAL} />
        <h3 className={styles.group}>
          Playback, on the Animate tab
          {!isAvailable('animate') && <span className={styles.soon}>{comingIn('animate')}</span>}
        </h3>
        <ShortcutList rows={PLAYBACK} />
        <button type="button" className={styles.close} onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
    </Dialog>
  );
}

function ShortcutList({ rows }: { rows: [string, string][] }) {
  return (
    <dl className={styles.list}>
      {rows.map(([keys, label]) => (
        <div key={keys} className={styles.row}>
          <dt>{label}</dt>
          <dd>
            <Kbd keys={keys} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
