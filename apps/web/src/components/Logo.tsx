import { APP_NAME } from '@dryrun/core';
import styles from './Logo.module.css';

/** Three array cells with the yellow pointer under one: the animator's most common picture. */
export function Logo() {
  return (
    <span className={styles.logo}>
      <svg className={styles.mark} viewBox="0 0 20 20" aria-hidden="true">
        <g fill="none" stroke="currentColor" strokeWidth="1.4">
          <rect x="1.5" y="3.5" width="5.5" height="6.5" rx="1" />
          <rect x="7.25" y="3.5" width="5.5" height="6.5" rx="1" />
          <rect x="13" y="3.5" width="5.5" height="6.5" rx="1" />
        </g>
        <path d="M10 12.5l-3 4.5h6z" fill="var(--c-yellow)" />
      </svg>
      <span className={styles.word}>{APP_NAME}</span>
    </span>
  );
}
