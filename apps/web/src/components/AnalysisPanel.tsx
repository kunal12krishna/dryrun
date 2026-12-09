import { comingIn, isAvailable, type Capability } from '@dryrun/core';
import { useRef, type KeyboardEvent } from 'react';
import { ANALYSIS_TABS, useApp, type AnalysisTab } from '../state/store';
import { ComplexityPanel } from './ComplexityPanel';
import styles from './AnalysisPanel.module.css';

interface TabInfo {
  label: string;
  capability: Capability;
  heading: string;
  body: string;
}

const TABS: Record<AnalysisTab, TabInfo> = {
  approach: {
    label: 'Approach',
    capability: 'approach',
    heading: 'Hints before you code',
    body: 'Reads the problem’s constraints and wording, then suggests which patterns fit, one hint at a time. It starts with the time budget and stops short of a solution.',
  },
  complexity: {
    label: 'Complexity',
    capability: 'complexity',
    heading: 'Your solution’s real Big-O',
    body: 'Times your code on inputs of growing size, fits the growth curve, and checks it against what the constraints allow.',
  },
  debug: {
    label: 'Debug',
    capability: 'debug',
    heading: 'Find where it goes wrong',
    body: 'Give it a brute-force solution. It searches for the smallest input where the two disagree, then points to the step where yours goes off track.',
  },
  animate: {
    label: 'Animate',
    capability: 'animate',
    heading: 'Watch it run',
    body: 'Replays your solution step by step: pointers sliding, tables filling, recursion unfolding, with a caption for each move.',
  },
};

export function AnalysisPanel() {
  const active = useApp((s) => s.activeTab);
  const setActive = useApp((s) => s.setActiveTab);
  const tabRefs = useRef(new Map<AnalysisTab, HTMLButtonElement>());

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const index = ANALYSIS_TABS.indexOf(active);
    let next: number;
    if (e.key === 'ArrowRight') next = (index + 1) % ANALYSIS_TABS.length;
    else if (e.key === 'ArrowLeft')
      next = (index - 1 + ANALYSIS_TABS.length) % ANALYSIS_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = ANALYSIS_TABS.length - 1;
    else return;
    e.preventDefault();
    const tab = ANALYSIS_TABS[next];
    if (!tab) return;
    setActive(tab);
    tabRefs.current.get(tab)?.focus();
  };

  const info = TABS[active];

  return (
    <section className={styles.panel} aria-label="Analysis">
      <div className={styles.tabs} role="tablist" aria-label="Analysis tools">
        {ANALYSIS_TABS.map((tab) => (
          <button
            key={tab}
            ref={(el) => {
              if (el) tabRefs.current.set(tab, el);
              else tabRefs.current.delete(tab);
            }}
            type="button"
            role="tab"
            id={`tab-${tab}`}
            aria-selected={tab === active}
            aria-controls={`panel-${tab}`}
            tabIndex={tab === active ? 0 : -1}
            className={styles.tab}
            onClick={() => setActive(tab)}
            onKeyDown={onKeyDown}
          >
            {TABS[tab].label}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`panel-${active}`}
        aria-labelledby={`tab-${active}`}
        className={active === 'animate' ? `${styles.content} ${styles.canvas}` : styles.content}
        data-testid={`panel-${active}`}
      >
        {active === 'complexity' && isAvailable('complexity') && <ComplexityPanel />}
        {!isAvailable(info.capability) && (
          <div className={styles.empty}>
            <h3 className={styles.heading}>{info.heading}</h3>
            <p className={styles.body}>{info.body}</p>
            <p className={styles.milestone}>{comingIn(info.capability)}</p>
          </div>
        )}
      </div>
    </section>
  );
}
