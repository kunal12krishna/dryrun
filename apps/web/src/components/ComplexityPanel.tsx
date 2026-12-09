import { SHAPE_LABEL, type ComplexityResult } from '@dryrun/complexity';
import { formatComplexity, formatParamType } from '@dryrun/core';
import { formatN, formatSeconds } from '../lib/format';
import { analyseComplexity, cancelComplexity } from '../services/actions';
import { selectEntry, useSession } from '../state/session';
import { useApp } from '../state/store';
import { Button } from './Button';
import { ComplexityChart } from './ComplexityChart';
import styles from './ComplexityPanel.module.css';

export function ComplexityPanel() {
  const c = useSession((s) => s.complexity);
  const language = useApp((s) => s.language);

  return (
    <div className={styles.panel}>
      <Controls />
      {language !== 'python' && (
        <p className={styles.note}>C++ analysis arrives in M2. Switch to Python to analyse now.</p>
      )}
      {c.status === 'running' && <Progress />}
      {c.status === 'error' && c.error && <p className={styles.error}>{c.error}</p>}
      {c.status === 'done' && c.result && <Result result={c.result} />}
      {c.status === 'idle' && <Intro />}
    </div>
  );
}

function Controls() {
  const c = useSession((s) => s.complexity);
  const entry = useSession(selectEntry);
  const running = c.status === 'running';
  const growable = (entry?.params ?? []).filter((p) =>
    ['array', 'string', 'treenode', 'listnode', 'int'].includes(p.type.kind),
  );
  return (
    <div className={styles.controls}>
      {running ? (
        <Button onClick={cancelComplexity}>Stop</Button>
      ) : (
        <Button variant="primary" onClick={() => void analyseComplexity()}>
          Analyse complexity
        </Button>
      )}
      <div className={styles.segmented} role="radiogroup" aria-label="Measure">
        {(['time', 'ops'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={c.mode === m}
            className={styles.segment}
            disabled={running}
            onClick={() => useSession.getState().setComplexityMode(m)}
          >
            {m === 'time' ? 'Time' : 'Operation count'}
          </button>
        ))}
      </div>
      {growable.length > 1 && (
        <label className={styles.field}>
          <span>Grows with</span>
          <select
            value={c.sizeParamOverride ?? ''}
            disabled={running}
            onChange={(e) => useSession.getState().setSizeParamOverride(e.target.value || null)}
          >
            <option value="">auto</option>
            {growable.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}: {formatParamType(p.type)}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

function Intro() {
  const mode = useSession((s) => s.complexity.mode);
  return (
    <div className={styles.intro}>
      <h3 className={styles.introTitle}>Your solution’s real Big-O</h3>
      <p className={styles.note}>
        Runs your code on generated inputs of growing size, tries several input shapes to find the
        slowest, fits growth curves and compares the winner with what the constraints allow.
      </p>
      <p className={styles.note}>{modeExplanation(mode)}</p>
    </div>
  );
}

function modeExplanation(mode: 'time' | 'ops'): string {
  return mode === 'time'
    ? 'Time measures wall-clock time in this browser. It sees everything, including work hidden inside built-ins, but timings drift, so close growth rates (n vs n log n) may come out as a tie.'
    : 'Operation count tallies the lines and loop steps your code executes, plus the known cost of built-ins like sorted, list.insert and heappush. It’s exact and repeatable, but can’t see `x in list`, slicing or concatenation.';
}

function Progress() {
  const p = useSession((s) => s.complexity.progress);
  const runtime = useSession((s) => s.runtime);
  let text = 'Starting…';
  if (p?.phase === 'loading')
    text =
      runtime.status === 'loading'
        ? 'Loading Python first (see the bar above)…'
        : 'Preparing your code…';
  if (p?.phase === 'shapes')
    text = `Finding the slowest input shape at n = ${formatN(p.n ?? 0)} (${p.done + 1} of ${p.total})`;
  if (p?.phase === 'ladder')
    text = `Measuring n = ${formatN(p.n ?? 0)} (size ${p.done + 1} of ${p.total})`;
  if (p?.phase === 'fitting') text = 'Fitting curves…';
  const fraction = p && p.phase === 'ladder' ? p.done / Math.max(1, p.total) : 0;
  return (
    <div className={styles.progress} role="status" aria-live="polite">
      <span>{text}</span>
      <span className={styles.track} aria-hidden="true">
        <span className={styles.fill} style={{ transform: `scaleX(${fraction})` }} />
      </span>
    </div>
  );
}

function Result({ result }: { result: ComplexityResult }) {
  const fit = result.fit;
  const maxN =
    useSession((s) => s.budget?.maxSize) ?? result.points[result.points.length - 1]?.n ?? 0;
  const otherMode = result.mode === 'time' ? 'ops' : 'time';

  return (
    <div className={styles.result}>
      <Verdict result={result} />

      {result.extrapolated && (
        <p className={styles.extrapolated}>
          <strong>Extrapolated:</strong>{' '}
          {result.stop.reason === 'recursion-limit'
            ? result.stop.recursion?.source === 'browser-stack'
              ? 'stopped at the browser’s recursion limit.'
              : 'stopped at Python’s recursion limit.'
            : result.stop.reason === 'time-cap'
              ? 'stopped where a single call got too slow.'
              : 'stopped when the analysis time budget ran out.'}{' '}
          {result.stop.detail} The curve is fitted on the {result.points.length} sizes measured, up
          to n = {formatN(result.largestMeasuredN)}.
        </p>
      )}
      {result.stop.reason === 'error' && <p className={styles.error}>{result.stop.detail}</p>}

      {result.points.length > 0 && <ComplexityChart result={result} maxN={maxN} />}

      <dl className={styles.facts}>
        <div>
          <dt>Slowest input</dt>
          <dd>
            {SHAPE_LABEL[result.worstShape]}
            {result.shapeProbe.results.length > 1 && (
              <span className={styles.muted}>
                {' '}
                (at n = {formatN(result.shapeProbe.n)}:{' '}
                {result.shapeProbe.results
                  .map(
                    (r) =>
                      `${SHAPE_LABEL[r.shape]} ${result.mode === 'time' ? formatSeconds(r.y) : `${Math.round(r.y).toLocaleString('en-US')} ops`}`,
                  )
                  .join(', ')}
                )
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt>Sizes</dt>
          <dd>
            {result.points.length} sizes of {result.sizeParam}, from{' '}
            {formatN(result.points[0]?.n ?? 0)} to {formatN(result.largestMeasuredN)} in{' '}
            {formatSeconds(result.elapsedMs / 1000)}
          </dd>
        </div>
        <div>
          <dt>Measured</dt>
          <dd>{modeExplanation(result.mode)}</dd>
        </div>
      </dl>

      {fit && (fit.tieGroup.length > 1 || fit.inconclusive) && (
        <div className={styles.followup}>
          <p className={styles.note}>
            {result.mode === 'time'
              ? 'Timing can’t separate these growth rates. An operation count is exact and usually can.'
              : 'Counting can’t settle this. Timing sees work inside built-ins that counting misses.'}
          </p>
          <Button
            onClick={() => {
              useSession.getState().setComplexityMode(otherMode);
              void analyseComplexity();
            }}
          >
            {result.mode === 'time' ? 'Separate them with an operation count' : 'Check with timing'}
          </Button>
        </div>
      )}
    </div>
  );
}

function Verdict({ result }: { result: ComplexityResult }) {
  const fit = result.fit;
  const budget = result.budget;
  if (!fit)
    return <p className={styles.error}>Not enough sizes could be measured to fit a curve.</p>;

  const pct = Math.round(fit.confidence * 100);
  const others = fit.tieGroup.filter((c) => c !== fit.best.cls);
  const verdictClass =
    budget?.verdict === 'too-slow'
      ? styles.bad
      : budget?.verdict === 'fits'
        ? styles.good
        : budget?.verdict === 'borderline'
          ? styles.warn
          : '';

  return (
    <div className={styles.verdictBlock}>
      <div className={`${styles.chip} ${verdictClass}`}>
        <span className={styles.big}>
          {fit.inconclusive ? 'Inconclusive' : formatComplexity(fit.best.cls)}
          {fit.best.cls === '2^n' && fit.best.base && fit.best.base !== 2 ? (
            <span className={styles.base}> ≈ {fit.best.base.toFixed(2)}ⁿ</span>
          ) : null}
        </span>
        {!fit.inconclusive && <span className={styles.conf}>{pct}% confident</span>}
      </div>
      {fit.inconclusive && fit.reason && <p className={styles.note}>{fit.reason}</p>}
      {!fit.inconclusive && others.length > 0 && (
        <p className={styles.note}>Can’t rule out {others.map(formatComplexity).join(' or ')}.</p>
      )}
      {budget && (
        <p className={styles.budgetLine}>
          {budget.label}{' '}
          {budget.verdict === 'too-slow' && (
            <strong className={styles.badText}>This solution is too slow for those limits.</strong>
          )}
          {budget.verdict === 'fits' && (
            <strong className={styles.goodText}>This solution fits.</strong>
          )}
          {budget.verdict === 'borderline' && (
            <strong className={styles.warnText}>
              Borderline: depends which of the tied growth rates it really is.
            </strong>
          )}
        </p>
      )}
      {result.estimateAtMax && (
        <p className={styles.note}>
          At n = {formatN(result.estimateAtMax.n)} one call would take about{' '}
          {formatSeconds(result.estimateAtMax.seconds)}
          {result.estimateAtMax.tooSlow ? ', over the 1–2 s a judge usually allows' : ''}. This is
          an extrapolation from the fitted curve, in this browser.
        </p>
      )}
    </div>
  );
}
