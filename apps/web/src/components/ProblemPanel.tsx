import { CAPABILITY_MILESTONE } from '@dryrun/core';
import { useApp } from '../state/store';
import { PanelHeader } from './PanelHeader';
import styles from './ProblemPanel.module.css';

export function ProblemPanel() {
  const collapsed = useApp((s) => s.problemCollapsed);
  const toggle = useApp((s) => s.toggleProblem);

  return (
    <section className={styles.panel} aria-labelledby="problem-heading" data-collapsed={collapsed}>
      <PanelHeader title="Problem" id="problem-heading">
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={!collapsed}
          aria-controls="problem-body"
          onClick={toggle}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true" className={styles.chevron}>
            <path
              d="M4 6l4 4 4-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
          <span className="visually-hidden">{collapsed ? 'Show problem' : 'Hide problem'}</span>
        </button>
      </PanelHeader>
      {!collapsed && (
        <div id="problem-body" className={styles.body}>
          <p className={styles.lead}>No problem loaded.</p>
          <p className={styles.note}>
            Problem input arrives in {CAPABILITY_MILESTONE['problem-paste']}: paste a statement and
            its constraints become editable chips. The editor below works without one.
          </p>
        </div>
      )}
    </section>
  );
}
