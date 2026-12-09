import type { Constraint, RunOutcome } from '@dryrun/core';
import { useState } from 'react';
import { formatN, formatSeconds, preview } from '../lib/format';
import { describeOutcome } from '../services/messages';
import { useSession, type ExampleResult } from '../state/session';
import { useApp } from '../state/store';
import { PanelHeader } from './PanelHeader';
import styles from './ProblemPanel.module.css';

export function ProblemPanel() {
  const collapsed = useApp((s) => s.problemCollapsed);
  const toggle = useApp((s) => s.toggleProblem);
  const problem = useSession((s) => s.problem);

  return (
    <section className={styles.panel} aria-labelledby="problem-heading" data-collapsed={collapsed}>
      <PanelHeader title={problem ? problem.title : 'Problem'} id="problem-heading">
        <div className={styles.headerActions}>
          {problem && (
            <button
              type="button"
              className={styles.link}
              onClick={() => useApp.getState().setPasteOpen(true)}
            >
              Replace
            </button>
          )}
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
        </div>
      </PanelHeader>
      {!collapsed && (
        <div id="problem-body" className={styles.body}>
          {problem ? <ProblemDetails /> : <EmptyProblem />}
        </div>
      )}
    </section>
  );
}

function EmptyProblem() {
  return (
    <div className={styles.empty}>
      <p className={styles.lead}>No problem loaded.</p>
      <p className={styles.note}>
        Paste one to get its examples and constraints, or start from a sample. The editor and
        complexity analysis also work without a problem.
      </p>
      <div className={styles.emptyActions}>
        <button
          type="button"
          className={styles.action}
          onClick={() => useApp.getState().setPasteOpen(true)}
        >
          Paste a problem
        </button>
        <button
          type="button"
          className={styles.action}
          onClick={() => useApp.getState().setSamplesOpen(true)}
        >
          Try a sample
        </button>
      </div>
    </div>
  );
}

function ProblemDetails() {
  const problem = useSession((s) => s.problem);
  const notes = useSession((s) => s.parsed?.notes ?? []);
  const budget = useSession((s) => s.budget);
  const run = useSession((s) => s.run);
  const [expanded, setExpanded] = useState(false);
  if (!problem) return null;

  const passed = run.results.filter((r) => r.verdict === 'pass').length;

  return (
    <>
      {problem.statement && (
        <div className={styles.statementWrap}>
          <p className={expanded ? styles.statement : `${styles.statement} ${styles.clamped}`}>
            {problem.statement}
          </p>
          <button type="button" className={styles.link} onClick={() => setExpanded((e) => !e)}>
            {expanded ? 'Show less' : 'Show more'}
          </button>
        </div>
      )}

      <h3 className={styles.subhead}>Constraints</h3>
      {problem.constraints.length === 0 ? (
        <p className={styles.note}>
          None found. Complexity analysis will use default sizes (up to 100 000).
        </p>
      ) : (
        <ul className={styles.chips} aria-label="Constraints">
          {problem.constraints.map((c, i) => (
            <ConstraintChip key={`${c.variable}-${i}`} c={c} index={i} />
          ))}
        </ul>
      )}
      {budget && <p className={styles.budget}>{budget.label}</p>}
      {notes.length > 0 && (
        <ul className={styles.notes}>
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      <h3 className={styles.subhead}>
        Examples
        {run.status === 'done' && run.results.length > 0 && (
          <span className={passed === run.results.length ? styles.allPass : styles.someFail}>
            {passed} of {run.results.length} passed
          </span>
        )}
        {run.status === 'running' && <span className={styles.muted}>Running…</span>}
      </h3>
      {run.message && <p className={styles.note}>{run.message}</p>}
      {problem.examples.length === 0 ? (
        <p className={styles.note}>None could be read from the text.</p>
      ) : (
        <ol className={styles.examples}>
          {problem.examples.map((ex, i) => (
            <ExampleRow
              key={i}
              index={i}
              input={ex.inputs.map((x) => `${x.name} = ${preview(x.value, 60)}`).join(', ')}
              expected={ex.expected === undefined ? undefined : preview(ex.expected, 60)}
              result={run.results.find((r) => r.index === i)}
            />
          ))}
        </ol>
      )}
    </>
  );
}

function ConstraintChip({ c, index }: { c: Constraint; index: number }) {
  const [editing, setEditing] = useState(false);
  const range = `${Number.isFinite(c.min) ? formatN(c.min) : '−∞'} … ${Number.isFinite(c.max) ? formatN(c.max) : '∞'}`;
  if (!editing) {
    return (
      <li>
        <button
          type="button"
          className={styles.chip}
          title={`From: ${c.raw}. Click to edit.`}
          onClick={() => setEditing(true)}
        >
          <span className={styles.chipVar}>{c.variable}</span>
          <span>{range}</span>
        </button>
      </li>
    );
  }
  const commit = (form: HTMLFormElement) => {
    const data = new FormData(form);
    const min = Number(data.get('min'));
    const max = Number(data.get('max'));
    if (Number.isFinite(min) && Number.isFinite(max) && min <= max)
      useSession.getState().updateConstraint(index, { min, max });
    setEditing(false);
  };
  return (
    <li>
      <form
        className={styles.chipEdit}
        onSubmit={(e) => {
          e.preventDefault();
          commit(e.currentTarget);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setEditing(false);
        }}
      >
        <span className={styles.chipVar}>{c.variable}</span>
        <input
          name="min"
          aria-label={`${c.variable} minimum`}
          defaultValue={Number.isFinite(c.min) ? c.min : ''}
          autoFocus
        />
        <span>…</span>
        <input
          name="max"
          aria-label={`${c.variable} maximum`}
          defaultValue={Number.isFinite(c.max) ? c.max : ''}
        />
        <button type="submit" className={styles.link}>
          Save
        </button>
      </form>
    </li>
  );
}

function ExampleRow({
  index,
  input,
  expected,
  result,
}: {
  index: number;
  input: string;
  expected: string | undefined;
  result: ExampleResult | undefined;
}) {
  return (
    <li className={styles.example} data-verdict={result?.verdict ?? 'pending'}>
      <div className={styles.exampleLine}>
        <span className={styles.mark} aria-hidden="true" />
        <code className={styles.code}>{input}</code>
      </div>
      <div className={styles.exampleLine}>
        <span className={styles.label}>Expected</span>
        <code className={styles.code}>{expected ?? 'not readable from the text'}</code>
      </div>
      {result && <ResultLine result={result} />}
      {result?.stdout && <pre className={styles.stdout}>{result.stdout}</pre>}
      <span className="visually-hidden">
        Example {index + 1}: {result ? result.verdict : 'not run'}
      </span>
    </li>
  );
}

function ResultLine({ result }: { result: ExampleResult }) {
  const o: RunOutcome = result.outcome;
  if (o.kind === 'ok') {
    return (
      <div className={styles.exampleLine}>
        <span className={styles.label}>Got</span>
        <code className={styles.code}>{preview(o.value, 60)}</code>
        <span className={styles.muted}>{formatSeconds(result.wallMs / 1000)}</span>
        {result.verdict === 'same-items-different-order' && (
          <span className={styles.hint}>
            Same items, different order. Fine if any order is accepted.
          </span>
        )}
      </div>
    );
  }
  return <p className={styles.error}>{describeOutcome(o)}</p>;
}
