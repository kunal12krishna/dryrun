import { LANGUAGE_LABEL, formatParamType } from '@dryrun/core';
import { lazy, Suspense } from 'react';
import { selectEntry, useSession } from '../state/session';
import { useApp } from '../state/store';
import { PanelHeader } from './PanelHeader';
import styles from './EditorPanel.module.css';

// The editor is the largest chunk of the shell, so it loads after first paint.
const CodeEditor = lazy(() => import('../editor/CodeEditor'));

function EntryPicker() {
  const language = useApp((s) => s.language);
  const functions = useSession((s) => s.functions);
  const entry = useSession(selectEntry);
  const override = useSession((s) => s.entryOverride);
  if (language !== 'python') return <span className={styles.meta}>{LANGUAGE_LABEL[language]}</span>;
  if (!entry) return <span className={styles.meta}>No function found yet</span>;
  const signature = `${entry.name}(${entry.params.map((p) => `${p.name}: ${formatParamType(p.type)}`).join(', ')})`;
  return (
    <label className={styles.entry} title={signature}>
      <span className={styles.meta}>Runs</span>
      <select
        className={styles.select}
        value={override ?? ''}
        onChange={(e) => useSession.getState().setEntryOverride(e.target.value || null)}
        aria-label="Function to run"
      >
        <option value="">{`${entry.className ? `${entry.className}.` : ''}${entry.name} (auto)`}</option>
        {functions
          .filter((f) => !f.name.startsWith('__'))
          .map((f) => (
            <option key={`${f.className ?? ''}.${f.name}.${f.line}`} value={f.name}>
              {f.className ? `${f.className}.` : ''}
              {f.name}
            </option>
          ))}
      </select>
    </label>
  );
}

export function EditorPanel() {
  return (
    <section className={styles.panel} aria-labelledby="solution-heading">
      <PanelHeader title="Solution" id="solution-heading">
        <EntryPicker />
      </PanelHeader>
      <div className={styles.body}>
        <Suspense fallback={<div className={styles.loading}>Loading editor…</div>}>
          <CodeEditor />
        </Suspense>
      </div>
    </section>
  );
}
