import { LANGUAGE_LABEL } from '@dryrun/core';
import { lazy, Suspense } from 'react';
import { useApp } from '../state/store';
import { PanelHeader } from './PanelHeader';
import styles from './EditorPanel.module.css';

// The editor is the largest chunk of the shell, so it loads after first paint.
const CodeEditor = lazy(() => import('../editor/CodeEditor'));

export function EditorPanel() {
  const language = useApp((s) => s.language);
  return (
    <section className={styles.panel} aria-labelledby="solution-heading">
      <PanelHeader title="Solution" id="solution-heading">
        <span className={styles.language}>{LANGUAGE_LABEL[language]}</span>
      </PanelHeader>
      <div className={styles.body}>
        <Suspense fallback={<div className={styles.loading}>Loading editor…</div>}>
          <CodeEditor />
        </Suspense>
      </div>
    </section>
  );
}
