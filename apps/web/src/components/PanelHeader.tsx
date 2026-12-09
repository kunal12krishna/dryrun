import type { ReactNode } from 'react';
import styles from './PanelHeader.module.css';

export function PanelHeader({
  title,
  children,
  id,
}: {
  title: string;
  id?: string;
  children?: ReactNode;
}) {
  return (
    <div className={styles.header}>
      <h2 className={styles.title} id={id}>
        {title}
      </h2>
      {children}
    </div>
  );
}
