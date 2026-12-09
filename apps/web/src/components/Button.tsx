import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './Button.module.css';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'ghost' | 'quiet';
  /** Visually and semantically unavailable, but still focusable and clickable so it can
   * explain why (e.g. "Arrives in M1"). */
  unavailable?: boolean;
  children: ReactNode;
}

export function Button({ variant = 'ghost', unavailable = false, className, ...rest }: Props) {
  const classes = [
    styles.button,
    styles[variant],
    unavailable ? styles.unavailable : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button type="button" className={classes} aria-disabled={unavailable || undefined} {...rest} />
  );
}
