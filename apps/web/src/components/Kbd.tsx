import { isApple } from '../lib/platform';
import { shortcutLabel } from '../lib/shortcuts';
import styles from './Kbd.module.css';

export function Kbd({ keys }: { keys: string }) {
  const parts = shortcutLabel(keys, isApple);
  return (
    <span className={styles.combo} aria-label={parts.join(' ')}>
      {parts.map((part, i) => (
        <kbd key={i} className={styles.key}>
          {part}
        </kbd>
      ))}
    </span>
  );
}
